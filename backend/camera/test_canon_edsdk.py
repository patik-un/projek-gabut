import base64
import ctypes as c
import io
import json
from pathlib import Path
import tempfile
import unittest

from camera.canon_edsdk import (
    CanonSession, DeviceInfo, DirectoryItem, EVF_OUTPUT_DEVICE, REF, REQUEST_TRANSFER,
    SAVE_TO, U32, U64, serve,
)


class FakeCanonSdk:
    def __init__(self):
        self.properties = {SAVE_TO: 1, EVF_OUTPUT_DEVICE: 1}
        self.jpeg = b"\xff\xd8test\xff\xd9"
        self.buffer = c.create_string_buffer(self.jpeg)
        self.handler = None
        self.take_picture = False
        self.canceled = []
        self.completed = []
        self.released = []

    def __getattr__(self, name):
        if name in {
            "EdsInitializeSDK", "EdsTerminateSDK", "EdsOpenSession", "EdsCloseSession",
            "EdsSetCapacity", "EdsDownloadEvfImage",
        }:
            return lambda *args: 0
        raise AttributeError(name)

    @staticmethod
    def write(pointer, value_type, value):
        c.cast(pointer, c.POINTER(value_type))[0] = value
        return 0

    def EdsGetCameraList(self, out):
        return self.write(out, REF, 1)

    def EdsGetChildCount(self, camera_list, out):
        return self.write(out, U32, 1)

    def EdsGetChildAtIndex(self, camera_list, index, out):
        return self.write(out, REF, 2)

    def EdsGetDeviceInfo(self, camera, out):
        c.cast(out, c.POINTER(DeviceInfo)).contents.description = b"Canon EOS 600D"
        return 0

    def EdsRelease(self, reference):
        self.released.append(reference.value if isinstance(reference, REF) else reference)
        return 0

    def EdsGetPropertyData(self, camera, prop, index, size, out):
        return self.write(out, U32, self.properties[prop])

    def EdsSetPropertyData(self, camera, prop, index, size, data):
        if prop not in self.properties:
            return 0x50
        self.properties[prop] = c.cast(data, c.POINTER(U32)).contents.value
        return 0

    def EdsSetObjectEventHandler(self, camera, event, handler, context):
        self.handler = handler
        return 0

    def EdsSendCommand(self, camera, command, parameter):
        self.take_picture = True
        return 0

    def EdsGetEvent(self):
        if self.take_picture:
            self.take_picture = False
            self.handler(REQUEST_TRANSFER, 10, None)
            self.handler(REQUEST_TRANSFER, 11, None)
        return 0

    def EdsGetDirectoryItemInfo(self, item, out):
        info = c.cast(out, c.POINTER(DirectoryItem)).contents
        info.name = b"IMG.CR2" if item == 10 else b"IMG.JPG"
        info.size = len(self.jpeg)
        return 0

    def EdsCreateMemoryStream(self, size, out):
        return self.write(out, REF, 3)

    def EdsCreateEvfImageRef(self, stream, out):
        return self.write(out, REF, 4)

    def EdsGetLength(self, stream, out):
        return self.write(out, U64, len(self.jpeg))

    def EdsGetPointer(self, stream, out):
        return self.write(out, REF, c.addressof(self.buffer))

    def EdsDownload(self, item, size, stream):
        return 0

    def EdsDownloadComplete(self, item):
        self.completed.append(item)
        return 0

    def EdsDownloadCancel(self, item):
        self.canceled.append(item)
        return 0


class CanonBridgeTest(unittest.TestCase):
    def test_settings_write_native_exposure_values_and_report_unsupported_controls(self):
        sdk = FakeCanonSdk()
        sdk.properties.update({0x402: 0, 0x405: 0x28, 0x406: 0x68, 0x106: 0})
        output = io.StringIO()
        request = {"command": "settings", "settings": {
            "iso": 800, "shutter_speed": "1/125", "aperture": "f/2.8",
            "white_balance_mode": "manual", "white_balance_kelvin": 5600,
        }}
        serve(CanonSession(sdk), io.StringIO(json.dumps(request)), output)
        result = json.loads(output.getvalue())
        self.assertEqual(result["applied"], ["ISO", "Shutter speed", "Aperture"])
        self.assertIn("White balance", result["rejected"])
        self.assertEqual(sdk.properties[0x402], 0x60)
        self.assertEqual(sdk.properties[0x405], 0x20)
        self.assertEqual(sdk.properties[0x406], 0x70)
        self.assertEqual(sdk.properties[0x106], 0)

    def test_protocol_transfers_preview_and_jpeg_and_restores_camera_properties(self):
        sdk = FakeCanonSdk()
        with tempfile.TemporaryDirectory() as directory:
            photo = Path(directory) / "foto uji é.jpg"
            requests = [
                {"command": "status"},
                {"command": "preview"},
                {"command": "capture", "output_path": str(photo)},
            ]
            source = io.StringIO("\n".join(map(json.dumps, requests)))
            output = io.StringIO()
            serve(CanonSession(sdk), source, output)
            status, preview, capture = map(json.loads, output.getvalue().splitlines())
            self.assertEqual(status["camera"]["model"], "Canon EOS 600D")
            self.assertEqual(base64.b64decode(preview["image_base64"]), sdk.jpeg)
            self.assertEqual(capture, {"success": True, "output_path": str(photo)})
            self.assertEqual(photo.read_bytes(), sdk.jpeg)

        self.assertEqual(sdk.canceled, [10])
        self.assertEqual(sdk.completed, [11])
        self.assertEqual(sdk.properties, {SAVE_TO: 1, EVF_OUTPUT_DEVICE: 1})
        self.assertIn(2, sdk.released)
