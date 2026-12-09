"""Windows Canon EDSDK worker, using Canon's modern 64-bit API.

SDK calls and its event pump stay on the worker's main thread.
The parent only communicates through the camera bridge JSON protocol.
"""

import base64
import ctypes as c
import json
import os
from pathlib import Path
import sys
import time

U32 = c.c_uint32
U64 = c.c_uint64
REF = c.c_void_p
WIN_CALLBACK = getattr(c, "WINFUNCTYPE", c.CFUNCTYPE)
OBJECT_HANDLER = WIN_CALLBACK(U32, U32, REF, REF)

SAVE_TO = 0x0000000B
SAVE_TO_HOST = 2
EVF_OUTPUT_DEVICE = 0x00000500
EVF_PC = 2
ISO_SPEED = 0x402
APERTURE = 0x405
SHUTTER_SPEED = 0x406
WHITE_BALANCE = 0x106
COLOR_TEMPERATURE = 0x107
ISO_VALUES = {"auto": 0, 100: 0x48, 200: 0x50, 400: 0x58, 800: 0x60,
              1600: 0x68, 3200: 0x70, 6400: 0x78}
APERTURE_VALUES = {"f/1.8": 0x15, "f/2.0": 0x18, "f/2.8": 0x20, "f/4.0": 0x28,
                   "f/5.6": 0x30, "f/8.0": 0x38, "f/11": 0x40}
SHUTTER_VALUES = {"1/1000": 0x88, "1/500": 0x80, "1/250": 0x78, "1/125": 0x70,
                  "1/60": 0x68, "1/30": 0x60, "1/15": 0x58, "1/8": 0x50, "1/4": 0x48}
REQUEST_TRANSFER = 0x00000208
TAKE_PICTURE = 0
PREVIEW_RETRY_ERRORS = {0x00000081, 0x0000A102}
MAX_JPEG_BYTES = 128 * 1024 * 1024


class DeviceInfo(c.Structure):
    _fields_ = [
        ("port", c.c_char * 256),
        ("description", c.c_char * 256),
        ("subtype", U32),
        ("reserved", U32),
    ]


class DirectoryItem(c.Structure):
    _fields_ = [
        ("size", U64),
        ("is_folder", c.c_int32),
        ("group_id", U32),
        ("option", U32),
        ("name", c.c_char * 256),
        ("format", U32),
        ("date_time", U32),
    ]


class Capacity(c.Structure):
    _fields_ = [("free_clusters", c.c_int32), ("bytes_per_sector", c.c_int32), ("reset", c.c_int32)]


class SdkError(RuntimeError):
    def __init__(self, operation, code):
        self.code = code
        super().__init__(f"{operation} gagal (Canon EDSDK 0x{code:08X}).")


def load_sdk(path):
    if sys.platform != "win32" or c.sizeof(REF) != 8:
        raise RuntimeError("Bridge Canon ini memerlukan backend Windows 64-bit.")
    dll_directory = os.add_dll_directory(str(path.parent))
    try:
        sdk = c.WinDLL(str(path))
    except OSError:
        dll_directory.close()
        raise
    sdk.dll_directory = dll_directory

    signatures = {
        "EdsInitializeSDK": (),
        "EdsTerminateSDK": (),
        "EdsGetEvent": (),
        "EdsGetCameraList": (c.POINTER(REF),),
        "EdsGetChildCount": (REF, c.POINTER(U32)),
        "EdsGetChildAtIndex": (REF, c.c_int32, c.POINTER(REF)),
        "EdsGetDeviceInfo": (REF, c.POINTER(DeviceInfo)),
        "EdsRelease": (REF,),
        "EdsOpenSession": (REF,),
        "EdsCloseSession": (REF,),
        "EdsGetPropertyData": (REF, U32, c.c_int32, U32, REF),
        "EdsSetPropertyData": (REF, U32, c.c_int32, U32, REF),
        "EdsSetCapacity": (REF, Capacity),
        "EdsSetObjectEventHandler": (REF, U32, OBJECT_HANDLER, REF),
        "EdsSendCommand": (REF, U32, c.c_int32),
        "EdsCreateMemoryStream": (U64, c.POINTER(REF)),
        "EdsCreateEvfImageRef": (REF, c.POINTER(REF)),
        "EdsDownloadEvfImage": (REF, REF),
        "EdsGetPointer": (REF, c.POINTER(REF)),
        "EdsGetLength": (REF, c.POINTER(U64)),
        "EdsGetDirectoryItemInfo": (REF, c.POINTER(DirectoryItem)),
        "EdsDownload": (REF, U64, REF),
        "EdsDownloadComplete": (REF,),
        "EdsDownloadCancel": (REF,),
    }
    try:
        for name, arguments in signatures.items():
            function = getattr(sdk, name)
            function.argtypes = arguments
            function.restype = U32
    except AttributeError as error:
        dll_directory.close()
        raise RuntimeError("EDSDK.dll tidak memiliki API yang diperlukan. Gunakan SDK Canon Windows x64 terbaru.") from error
    return sdk


class CanonSession:
    def __init__(self, sdk):
        self.sdk = sdk
        self.camera = REF()
        self.model = ""
        self.initialized = False
        self.session_open = False
        self.original_properties = {}
        self.pending_photo = None
        self.transfer_error = None
        self.shooting = False
        self.handler = OBJECT_HANDLER(self._on_transfer)

    def call(self, operation, *args):
        error = getattr(self.sdk, operation)(*args)
        if error:
            raise SdkError(operation, error)

    def connect(self):
        if self.session_open:
            return
        self.call("EdsInitializeSDK")
        self.initialized = True
        cameras = REF()
        try:
            self.call("EdsGetCameraList", c.byref(cameras))
            count = U32()
            self.call("EdsGetChildCount", cameras, c.byref(count))
            if not count.value:
                raise RuntimeError("Canon EOS tidak ditemukan. Cek USB dan tutup EOS Utility jika sedang aktif.")
            self.call("EdsGetChildAtIndex", cameras, 0, c.byref(self.camera))
            info = DeviceInfo()
            self.call("EdsGetDeviceInfo", self.camera, c.byref(info))
            self.model = info.description.decode("utf-8", errors="replace")
            self.call("EdsOpenSession", self.camera)
            self.session_open = True
            self.call("EdsSetObjectEventHandler", self.camera, REQUEST_TRANSFER, self.handler, None)
        except Exception:
            if cameras:
                self.sdk.EdsRelease(cameras)
                cameras = REF()
            self.close()
            raise
        finally:
            if cameras:
                self.sdk.EdsRelease(cameras)

    def read_property(self, property_id):
        previous = U32()
        self.call("EdsGetPropertyData", self.camera, property_id, 0, c.sizeof(previous), c.byref(previous))
        return previous

    def write_property(self, property_id, value):
        updated = U32(value)
        self.call("EdsSetPropertyData", self.camera, property_id, 0, c.sizeof(updated), c.byref(updated))

    def set_property(self, property_id, value, *, add_flag=False):
        previous = self.read_property(property_id)
        updated = U32(value | previous.value if add_flag else value)
        if updated.value != previous.value:
            self.write_property(property_id, updated.value)
            self.original_properties.setdefault(property_id, previous)

    def apply_settings(self, settings):
        if not isinstance(settings, dict):
            raise ValueError("Pengaturan kamera tidak valid.")
        applied, rejected = [], []
        for key, label, property_id, options in (
            ("iso", "ISO", ISO_SPEED, ISO_VALUES),
            ("shutter_speed", "Shutter speed", SHUTTER_SPEED, SHUTTER_VALUES),
            ("aperture", "Aperture", APERTURE, APERTURE_VALUES),
        ):
            value = settings.get(key)
            if value is None or (value == "auto" and key != "iso"):
                continue
            if type(value) not in (str, int) or value not in options:
                rejected.append(label)
                continue
            try:
                self.write_property(property_id, options[value])
                applied.append(label)
            except SdkError:
                rejected.append(label)

        wb_mode = settings.get("white_balance_mode")
        if wb_mode is not None:
            try:
                if wb_mode == "auto":
                    self.write_property(WHITE_BALANCE, 0)
                elif wb_mode == "manual":
                    kelvin = settings.get("white_balance_kelvin")
                    if type(kelvin) is not int or not 2800 <= kelvin <= 10000 or kelvin % 100:
                        raise ValueError("Suhu warna di luar rentang Canon.")
                    previous_mode = self.read_property(WHITE_BALANCE)
                    self.write_property(WHITE_BALANCE, 9)
                    try:
                        self.write_property(COLOR_TEMPERATURE, kelvin)
                    except SdkError:
                        self.write_property(WHITE_BALANCE, previous_mode.value)
                        raise
                else:
                    raise ValueError("Mode white balance tidak valid.")
                applied.append("White balance")
            except (SdkError, ValueError):
                rejected.append("White balance")

        message = "Diterapkan: " + ", ".join(applied) + "." if applied else ""
        if rejected:
            message += (" " if message else "") + "Ditolak kamera: " + ", ".join(rejected) + "."
        return {"applied": applied, "rejected": rejected, "message": message or "Pilih pengaturan kamera."}

    def read_stream(self, stream):
        length, data = U64(), REF()
        self.call("EdsGetLength", stream, c.byref(length))
        self.call("EdsGetPointer", stream, c.byref(data))
        if not data or not 0 < length.value <= MAX_JPEG_BYTES:
            raise RuntimeError("Ukuran gambar Canon tidak valid.")
        jpeg = c.string_at(data, length.value)
        if not jpeg.startswith(b"\xff\xd8"):
            raise RuntimeError("Kamera tidak mengirim data JPEG.")
        return jpeg

    def preview(self):
        self.set_property(EVF_OUTPUT_DEVICE, EVF_PC, add_flag=True)
        stream, image = REF(), REF()
        try:
            self.call("EdsCreateMemoryStream", 0, c.byref(stream))
            self.call("EdsCreateEvfImageRef", stream, c.byref(image))
            deadline = time.monotonic() + 2.5
            while True:
                self.call("EdsGetEvent")
                try:
                    self.call("EdsDownloadEvfImage", self.camera, image)
                    return self.read_stream(stream)
                except SdkError as error:
                    if error.code not in PREVIEW_RETRY_ERRORS or time.monotonic() >= deadline:
                        raise
                    time.sleep(0.05)
        finally:
            if image:
                self.sdk.EdsRelease(image)
            if stream:
                self.sdk.EdsRelease(stream)

    def _on_transfer(self, event, item, _context):
        if not item:
            return 0
        completed = False
        stream = REF()
        try:
            if event != REQUEST_TRANSFER or not self.shooting or self.pending_photo is not None:
                return 0
            info = DirectoryItem()
            self.call("EdsGetDirectoryItemInfo", item, c.byref(info))
            if not info.name.lower().endswith((b".jpg", b".jpeg")):
                return 0
            if not 0 < info.size <= MAX_JPEG_BYTES:
                raise RuntimeError("Ukuran JPEG Canon melewati batas transfer.")
            self.call("EdsCreateMemoryStream", 0, c.byref(stream))
            self.call("EdsDownload", item, info.size, stream)
            self.call("EdsDownloadComplete", item)
            completed = True
            self.pending_photo = self.read_stream(stream)
        except Exception as error:
            self.transfer_error = error
        finally:
            if event == REQUEST_TRANSFER and not completed:
                self.sdk.EdsDownloadCancel(item)
            if stream:
                self.sdk.EdsRelease(stream)
            self.sdk.EdsRelease(item)
        return 0

    def capture(self, output_path):
        self.set_property(SAVE_TO, SAVE_TO_HOST)
        self.call("EdsSetCapacity", self.camera, Capacity(0x7FFFFFFF, 4096, 1))
        self.call("EdsGetEvent")
        self.pending_photo = None
        self.transfer_error = None
        self.shooting = True
        try:
            self.call("EdsSendCommand", self.camera, TAKE_PICTURE, 0)
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                self.call("EdsGetEvent")
                if self.transfer_error:
                    raise self.transfer_error
                if self.pending_photo is not None:
                    Path(output_path).write_bytes(self.pending_photo)
                    return
                time.sleep(0.04)
            raise RuntimeError("JPEG tidak diterima sebelum timeout. Cek fokus dan pilih JPEG atau RAW+JPEG pada kamera.")
        finally:
            self.shooting = False
            self.pending_photo = None

    def close(self):
        if self.session_open:
            for property_id, value in self.original_properties.items():
                self.sdk.EdsSetPropertyData(self.camera, property_id, 0, c.sizeof(value), c.byref(value))
            self.sdk.EdsCloseSession(self.camera)
        if self.camera:
            self.sdk.EdsRelease(self.camera)
        if self.initialized:
            self.sdk.EdsTerminateSDK()
        self.original_properties.clear()
        self.camera = REF()
        self.session_open = False
        self.initialized = False


def serve(session, source, output):
    try:
        for line in source:
            command = None
            try:
                request = json.loads(line)
                command = request["command"]
                session.connect()
                response = {"success": True}
                if command == "status":
                    session.call("EdsGetEvent")
                    response.update(connected=True, camera={"model": session.model},
                                    capabilities={"preview": True, "capture": True, "settings": True})
                elif command == "preview":
                    response["image_base64"] = base64.b64encode(session.preview()).decode("ascii")
                elif command == "capture":
                    path = request["output_path"]
                    session.capture(path)
                    response["output_path"] = path
                elif command == "settings":
                    response.update(session.apply_settings(request.get("settings")))
                else:
                    raise ValueError(f"Perintah Canon tidak didukung: {command}")
            except Exception as error:
                response = {"success": False, "message": str(error)}
                if command == "capture" or isinstance(error, SdkError) and error.code not in PREVIEW_RETRY_ERRORS:
                    session.close()
            print(json.dumps(response), file=output, flush=True)
    finally:
        session.close()


def main(arguments):
    if len(arguments) != 2 or arguments[1] != "--server":
        return 2
    try:
        sdk = load_sdk(Path(arguments[0]).resolve())
    except (OSError, RuntimeError) as error:
        # Reply to the first command so subprocess startup errors reach the UI.
        if sys.stdin.readline():
            print(json.dumps({"success": False, "message": f"Gagal memuat EDSDK.dll: {error}"}), flush=True)
        return 1
    serve(CanonSession(sdk), sys.stdin, sys.stdout)
    return 0
