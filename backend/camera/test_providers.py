import json
from io import BytesIO
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch

from PIL import Image

from camera.providers import (
    CameraProviderError,
    CameraProviderManager,
    NativeSdkBridgeProvider,
)


class NativeSdkBridgeProviderTest(unittest.TestCase):
    def setUp(self):
        # Keep the real pipe/process protocol while launching fixtures portably.
        # Windows CreateProcess does not honor a Python script's POSIX shebang.
        popen = subprocess.Popen
        def launch_fixture(args, *positional, **kwargs):
            command = [sys.executable, *args] if str(args[0]).endswith('.py') else args
            return popen(command, *positional, **kwargs)
        launcher = patch('camera.providers.subprocess.Popen', side_effect=launch_fixture)
        launcher.start()
        self.addCleanup(launcher.stop)

    def make_bridge(self, source):
        directory = tempfile.TemporaryDirectory()
        path = os.path.join(directory.name, "bridge.py")
        with open(path, "w") as file:
            file.write(textwrap.dedent(source))
        os.chmod(path, os.stat(path).st_mode | stat.S_IEXEC)
        self.addCleanup(directory.cleanup)
        return path

    def provider(self, bridge_path):
        env_name = "EVENT_BOOTH_TEST_CAMERA_BRIDGE"
        previous = os.environ.get(env_name)
        os.environ[env_name] = bridge_path
        self.addCleanup(self.restore_env, env_name, previous)
        return NativeSdkBridgeProvider(
            "test",
            "Test Camera",
            "Test SDK",
            env_name,
            "missing-test-bridge",
            persistent=True,
        )

    @staticmethod
    def restore_env(name, value):
        if value is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = value

    def test_persistent_bridge_reuses_process(self):
        bridge = self.make_bridge(
            """\
            #!/usr/bin/env python3
            import json
            import os
            import sys
            for line in sys.stdin:
                request = json.loads(line)
                print(json.dumps({
                    "success": True,
                    "connected": True,
                    "pid": os.getpid(),
                    "command": request["command"],
                }), flush=True)
            """
        )
        provider = self.provider(bridge)
        self.addCleanup(provider.close)

        # A fresh executable can take longer to launch; this test checks PID reuse.
        first = provider._command("status", timeout=5)
        second = provider._command("status", timeout=1)

        self.assertEqual(first["pid"], second["pid"])

    def test_timeout_stops_bridge_and_next_command_recovers(self):
        hanging_bridge = self.make_bridge(
            """\
            #!/usr/bin/env python3
            import sys
            import time
            for line in sys.stdin:
                time.sleep(2)
            """
        )
        working_bridge = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "mock_sdk_bridge.py",
        )
        provider = self.provider(hanging_bridge)
        self.addCleanup(provider.close)

        with self.assertRaisesRegex(CameraProviderError, "timeout"):
            provider._command("status", timeout=0.1)

        os.environ[provider.env_name] = working_bridge
        result = provider._command("status", timeout=1)
        self.assertTrue(result["connected"])

    def test_transport_error_can_retire_persistent_bridge(self):
        bridge = self.make_bridge(
            """\
            #!/usr/bin/env python3
            import json
            import sys
            for line in sys.stdin:
                print(json.dumps({"success": False, "message": "USB terputus", "restart_required": True}), flush=True)
            """
        )
        provider = self.provider(bridge)
        self.addCleanup(provider.close)
        with self.assertRaisesRegex(CameraProviderError, "USB terputus"):
            provider.preview_jpeg()
        self.assertIsNone(provider.process)


class CameraProviderManagerTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.manager = CameraProviderManager(self.directory.name)
        self.addCleanup(self.manager.close)

    def test_can_select_provider_when_bridge_is_unavailable(self):
        status = self.manager.select("canon_edsdk")
        selected = next(
            provider
            for provider in status["providers"]
            if provider["id"] == "canon_edsdk"
        )

        self.assertEqual(status["selected"], "canon_edsdk")
        self.assertFalse(selected["available"])

    def test_can_switch_from_native_provider_back_to_webcam(self):
        self.manager.select("sony_crsdk")
        status = self.manager.select("webcam")

        self.assertEqual(status["selected"], "webcam")

    def test_fcsdk_opt_in_runs_canon_as_persistent_bridge(self):
        bridge = os.path.join(self.directory.name, "fc-bridge")
        with open(bridge, "w"):
            pass
        with patch.dict(os.environ, {"EVENT_BOOTH_CANON_FCSDK_BRIDGE": bridge}, clear=True):
            provider = CameraProviderManager(self.directory.name).providers["canon_edsdk"]
            self.assertEqual(provider.bridge_command(), [bridge])
            self.assertTrue(provider.persistent)
            self.assertEqual(provider.status(probe=False)["sdk"], "FC.SDK")

    def test_packaged_windows_fcsdk_is_a_separate_canon_option(self):
        directory = Path(self.directory.name)
        bridge = directory / "event-booth-fcsdk-bridge.exe"
        bridge.touch()
        sdk = directory / "camera-sdk"
        sdk.mkdir()
        dll = sdk / "EDSDK.dll"
        dll.touch()
        with patch("camera.providers.sys.platform", "win32"), patch.dict(
            os.environ, {"EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE": str(bridge)}, clear=True
        ):
            manager = CameraProviderManager(self.directory.name)
            self.assertEqual(manager.providers["canon_edsdk"].bridge_command()[-2:],
                             ["--canon-edsdk-bridge", str(dll)])
            provider = manager.providers["canon_fcsdk"]
            self.assertEqual(provider.bridge_command(), [str(bridge)])
            self.assertTrue(provider.status(probe=False)["available"])
            self.assertTrue(provider.persistent)
            self.assertTrue(provider.retry_preview)

    def test_windows_uses_packaged_canon_worker_when_sdk_is_present(self):
        sdk = os.path.join(self.directory.name, "camera-sdk")
        os.mkdir(sdk)
        dll = os.path.join(sdk, "EDSDK.dll")
        with open(dll, "wb"):
            pass
        with patch("camera.providers.sys.platform", "win32"), patch.dict(os.environ, {}, clear=True):
            provider = CameraProviderManager(self.directory.name).providers["canon_edsdk"]
            self.assertTrue(provider.status(probe=False)["available"])
            self.assertTrue(provider.persistent)
            self.assertEqual(provider.bridge_command()[-2:], ["--canon-edsdk-bridge", dll])

    def test_explicit_canon_bridge_takes_precedence_on_windows(self):
        with patch("camera.providers.sys.platform", "win32"), patch.dict(
            os.environ, {"EVENT_BOOTH_CANON_EDSDK_BRIDGE": "custom.exe"}, clear=True
        ):
            provider = CameraProviderManager(self.directory.name).providers["canon_edsdk"]
            self.assertEqual(provider.bridge_command(), [os.path.abspath("custom.exe")])
            self.assertFalse(provider.persistent)


class SonyA6000ProviderTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.executable = self.root / "gphoto2"
        self.executable.touch(mode=0o700)
        sample = BytesIO()
        Image.new("RGB", (8, 8)).save(sample, format="JPEG")
        self.jpeg = sample.getvalue()
        platform = patch("camera.providers.sys.platform", "darwin")
        environment = patch.dict(os.environ, {"EVENT_BOOTH_GPHOTO2": str(self.executable)})
        for fixture in (platform, environment):
            fixture.start()
            self.addCleanup(fixture.stop)
        self.manager = CameraProviderManager(str(self.root))

    def run_gphoto(self, args, **options):
        if "--auto-detect" in args:
            stdout = "Other Camera  usb:001,001\nSony Alpha-A6000 (Control)  usb:002,003\n"
        else:
            self.assertIn("--port", args)
            self.assertIn("usb:002,003", args)
            stdout = "Model: ILCE-6000\n"
            if "--capture-image-and-download" in args:
                self.assertIn("--keep", args)
                (Path(options["cwd"]) / "capture.ARW").write_bytes(b"raw")
                (Path(options["cwd"]) / "capture.JPG").write_bytes(self.jpeg)
        return subprocess.CompletedProcess(args, 0, stdout=stdout, stderr="")

    def test_selects_and_captures_only_from_a6000_in_pc_remote_mode(self):
        output = self.root / "result.jpg"
        with patch("camera.providers.subprocess.run", side_effect=self.run_gphoto):
            selected = self.manager.select("sony_a6000")
            sony = next(item for item in selected["providers"] if item["id"] == "sony_a6000")
            self.assertTrue(sony["connected"])
            self.assertEqual(sony["capabilities"], {"capture": True, "preview": False, "settings": False})
            self.assertEqual(self.manager.capture(str(output)), str(output))

        self.assertEqual(output.read_bytes(), self.jpeg)
        self.assertFalse(list(self.root.glob(".sony-a6000-*")))

    def test_never_triggers_another_camera_when_a6000_is_absent(self):
        self.manager.selected = "sony_a6000"
        detected = subprocess.CompletedProcess([], 0, stdout="Other Camera  usb:001,001\n", stderr="")
        with patch("camera.providers.subprocess.run", return_value=detected) as run:
            with self.assertRaisesRegex(CameraProviderError, "PC Remote"):
                self.manager.capture(str(self.root / "result.jpg"))
        run.assert_called_once()
        self.assertFalse((self.root / "result.jpg").exists())

    def test_rejects_incomplete_jpeg_without_replacing_existing_photo(self):
        output = self.root / "result.jpg"
        original = self.jpeg
        output.write_bytes(original)
        self.jpeg = self.jpeg[:-10]
        self.manager.selected = "sony_a6000"
        with patch("camera.providers.subprocess.run", side_effect=self.run_gphoto):
            with self.assertRaisesRegex(CameraProviderError, "JPEG"):
                self.manager.capture(str(output))
        self.assertEqual(output.read_bytes(), original)

    def test_accepts_sony_jpeg_with_multiple_embedded_images(self):
        sample = BytesIO()
        primary = Image.new("RGB", (8, 8))
        primary.save(sample, format="MPO", save_all=True, append_images=[primary.copy()])
        self.jpeg = sample.getvalue()
        output = self.root / "result.jpg"
        self.manager.selected = "sony_a6000"
        with patch("camera.providers.subprocess.run", side_effect=self.run_gphoto):
            self.manager.capture(str(output))
        self.assertEqual(output.read_bytes(), self.jpeg)


if __name__ == "__main__":
    unittest.main()
