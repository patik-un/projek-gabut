import base64
import json
import os
import queue
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time

from PIL import Image


PROVIDER_CONFIG_FILENAME = "camera_provider.json"


class CameraProviderError(RuntimeError):
    pass


class NativeSdkBridgeProvider:
    def __init__(
        self,
        provider_id,
        name,
        sdk_name,
        env_name,
        default_binary,
        persistent=False,
        command_args=None,
        retry_preview=False,
    ):
        self.id = provider_id
        self.name = name
        self.sdk_name = sdk_name
        self.env_name = env_name
        self.default_binary = default_binary
        self.persistent = persistent
        self.command_args = command_args
        self.retry_preview = retry_preview
        self.process = None
        self.process_lock = threading.Lock()
        self.stderr_lock = threading.Lock()
        self.stderr_lines = []
        self.last_error = None
        self.last_seen_at = None

    def bridge_path(self):
        if self.command_args:
            return self.command_args[0]
        configured = (os.environ.get(self.env_name) or "").strip()

        if configured:
            return os.path.abspath(os.path.expanduser(configured))

        return shutil.which(self.default_binary)

    def bridge_command(self):
        path = self.bridge_path()
        return self.command_args or ([path] if path else [])

    def status(self, probe=True):
        bridge_path = self.bridge_path()

        if not bridge_path or not os.path.isfile(bridge_path):
            return {
                "id": self.id,
                "name": self.name,
                "sdk": self.sdk_name,
                "available": False,
                "connected": False,
                "persistent": self.persistent,
                "message": (
                    f"Bridge {self.sdk_name} belum terpasang. "
                    f"Atur {self.env_name} ke executable bridge."
                    + (" Pada Windows, gunakan EVENT_BOOTH_CANON_EDSDK_DLL untuk EDSDK.dll resmi."
                       if self.env_name == "EVENT_BOOTH_CANON_EDSDK_BRIDGE" and sys.platform == "win32" else "")
                ),
            }

        if not probe:
            return {
                "id": self.id,
                "name": self.name,
                "sdk": self.sdk_name,
                "available": True,
                "connected": None,
                "persistent": self.persistent,
                "message": "Bridge SDK tersedia. Pilih integrasi ini untuk memeriksa kamera.",
            }

        try:
            result = self._command("status", timeout=8)
        except CameraProviderError as error:
            self.last_error = str(error)
            return {
                "id": self.id,
                "name": self.name,
                "sdk": self.sdk_name,
                "available": True,
                "connected": False,
                "persistent": self.persistent,
                "message": str(error),
                "diagnostic": self._diagnostic(),
                "capabilities": {
                    "preview": True,
                    "capture": True,
                    "settings": True,
                },
            }

        self.last_error = None
        self.last_seen_at = int(time.time())
        return {
            "id": self.id,
            "name": self.name,
            "sdk": self.sdk_name,
            "available": True,
            "connected": bool(result.get("connected")),
            "persistent": self.persistent,
            "message": result.get("message") or (
                "Kamera terhubung" if result.get("connected") else "Kamera belum terhubung"
            ),
            "camera": result.get("camera"),
            "capabilities": {
                "preview": result.get("capabilities", {}).get("preview") or True,
                "capture": True,
                "settings": result.get("capabilities", {}).get("settings") or True,
                "autofocus": result.get("capabilities", {}).get("autofocus") is True,
            },
            "last_seen_at": self.last_seen_at,
        }

    def capture(self, output_path):
        result = self._command(
            "capture",
            {"output_path": output_path},
            timeout=45,
        )
        captured_path = result.get("output_path") or output_path

        if not os.path.isfile(captured_path):
            raise CameraProviderError(
                f"{self.name} tidak menghasilkan file capture: {captured_path}"
            )

        if os.path.abspath(captured_path) != os.path.abspath(output_path):
            shutil.copy2(captured_path, output_path)

        return output_path

    def preview_jpeg(self):
        result = self._command("preview", timeout=8)
        image_base64 = result.get("image_base64") or ""

        if "," in image_base64:
            image_base64 = image_base64.split(",", 1)[1]

        try:
            return base64.b64decode(image_base64, validate=True)
        except (ValueError, TypeError) as error:
            raise CameraProviderError(
                f"Preview {self.name} tidak valid"
            ) from error

    def apply_settings(self, settings):
        return self._command("settings", {"settings": settings}, timeout=8)

    def autofocus(self):
        if self.sdk_name != "FC.SDK":
            raise CameraProviderError("Autofokus live preview tersedia untuk kamera FC.SDK yang mendukungnya.")
        return self._command("autofocus", timeout=8)

    def close(self):
        with self.process_lock:
            self._stop_process_locked()

    def reconnect(self):
        self.close()
        return self.status()

    def _command(self, command, payload=None, timeout=15):
        command_line = self.bridge_command()

        if not command_line or not os.path.isfile(command_line[0]):
            raise CameraProviderError(
                f"Bridge {self.sdk_name} belum terpasang. Atur {self.env_name}."
            )

        request = {
            "protocol_version": 1,
            "command": command,
            **(payload or {}),
        }

        if self.persistent:
            return self._persistent_command(command_line, request, timeout)

        try:
            result = subprocess.run(
                command_line,
                input=json.dumps(request),
                text=True,
                capture_output=True,
                timeout=timeout,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise CameraProviderError(
                f"Gagal menjalankan bridge {self.name}: {error}"
            ) from error

        if result.returncode != 0:
            message = result.stderr.strip() or result.stdout.strip()
            raise CameraProviderError(
                message or f"Bridge {self.name} berhenti dengan kode {result.returncode}"
            )

        try:
            response = json.loads(result.stdout)
        except json.JSONDecodeError as error:
            raise CameraProviderError(
                f"Respons bridge {self.name} bukan JSON valid"
            ) from error

        if not response.get("success"):
            raise CameraProviderError(
                response.get("message") or f"Perintah {command} gagal"
            )

        self.last_error = None
        self.last_seen_at = int(time.time())
        return response

    def _persistent_command(self, command_line, request, timeout):
        with self.process_lock:
            if self.process is None or self.process.poll() is not None:
                try:
                    self.process = subprocess.Popen(
                        [*command_line, "--server"],
                        stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        text=True,
                        bufsize=1,
                    )
                except OSError as error:
                    raise CameraProviderError(
                        f"Gagal menjalankan bridge {self.name}: {error}"
                    ) from error
                with self.stderr_lock:
                    self.stderr_lines = []
                threading.Thread(
                    target=self._drain_stderr,
                    args=(self.process,),
                    daemon=True,
                ).start()

            try:
                self.process.stdin.write(json.dumps(request) + "\n")
                self.process.stdin.flush()
            except (BrokenPipeError, OSError) as error:
                self._stop_process_locked()
                raise CameraProviderError(
                    f"Koneksi bridge {self.name} terputus: {error}"
                ) from error

            response_queue = queue.Queue(maxsize=1)
            process = self.process

            def read_response():
                try:
                    response_queue.put(process.stdout.readline())
                except (OSError, ValueError):
                    response_queue.put("")

            threading.Thread(target=read_response, daemon=True).start()

            try:
                output = response_queue.get(timeout=timeout)
            except queue.Empty as error:
                diagnostic = self._diagnostic()
                self._stop_process_locked()
                message = f"Bridge {self.name} timeout saat perintah {request['command']}"
                if diagnostic:
                    message = f"{message}: {diagnostic}"
                self.last_error = message
                raise CameraProviderError(message) from error

            if not output:
                diagnostic = self._diagnostic()
                self._stop_process_locked()
                message = f"Bridge {self.name} berhenti tanpa respons"
                if diagnostic:
                    message = f"{message}: {diagnostic}"
                self.last_error = message
                raise CameraProviderError(message)

            try:
                response = json.loads(output)
            except json.JSONDecodeError as error:
                raise CameraProviderError(
                    f"Respons bridge {self.name} bukan JSON valid"
                ) from error

            if not response.get("success"):
                self.last_error = (
                    response.get("message") or f"Perintah {request['command']} gagal"
                )
                if response.get("restart_required") is True:
                    self._stop_process_locked()
                raise CameraProviderError(
                    self.last_error
                )

            self.last_error = None
            self.last_seen_at = int(time.time())
            return response

    def _drain_stderr(self, process):
        if not process.stderr:
            return

        try:
            for line in process.stderr:
                message = line.strip()
                if not message:
                    continue
                with self.stderr_lock:
                    self.stderr_lines = [*self.stderr_lines[-19:], message]
        except (OSError, ValueError):
            return

    def _diagnostic(self):
        with self.stderr_lock:
            return self.stderr_lines[-1] if self.stderr_lines else None

    def _stop_process_locked(self):
        process = self.process
        self.process = None

        if process is None:
            return

        try:
            if (self.command_args or self.retry_preview) and process.stdin:
                process.stdin.close()
                try:
                    process.wait(timeout=1)
                    return
                except subprocess.TimeoutExpired:
                    pass
            process.terminate()
            process.wait(timeout=3)
        except (OSError, subprocess.TimeoutExpired):
            try:
                process.kill()
                process.wait(timeout=1)
            except (OSError, subprocess.TimeoutExpired):
                pass
        finally:
            for stream in (process.stdin, process.stdout, process.stderr):
                if stream is None:
                    continue
                try:
                    stream.close()
                except OSError:
                    pass


class SonyA6000Provider:
    id = "sony_a6000"
    name = "Sony A6000 (USB)"
    capabilities = {"capture": True, "preview": False, "settings": False}
    retry_preview = False

    def __init__(self):
        self.lock = threading.Lock()

    def executable(self):
        configured = os.environ.get("EVENT_BOOTH_GPHOTO2", "").strip()
        if configured:
            return shutil.which(os.path.abspath(os.path.expanduser(configured)))
        return (
            shutil.which("gphoto2")
            or shutil.which("/opt/homebrew/bin/gphoto2")
            or shutil.which("/usr/local/bin/gphoto2")
        )

    @staticmethod
    def run(executable, *arguments, timeout, cwd=None):
        try:
            result = subprocess.run(
                [executable, *arguments], cwd=cwd, timeout=timeout,
                capture_output=True, text=True, check=False,
                env={**os.environ, "LC_ALL": "C"},
            )
        except (OSError, subprocess.TimeoutExpired) as error:
            raise CameraProviderError(f"Gagal mengakses Sony A6000: {error}") from error
        if result.returncode != 0:
            message = result.stderr.strip() or f"gPhoto2 berhenti dengan kode {result.returncode}."
            raise CameraProviderError(f"{message} Pastikan Imaging Edge Remote sudah ditutup.")
        return result.stdout

    def port(self, executable):
        devices = self.run(executable, "--auto-detect", timeout=4)
        for line in devices.splitlines():
            match = re.fullmatch(r"Sony[:\s]+Alpha-A6000 \(Control\)\s+(usb:\d+,\d+)", line.strip())
            if match:
                return match[1]
        raise CameraProviderError("Sony A6000 belum terdeteksi. Sambungkan USB dan pilih PC Remote.")

    def status(self, probe=True):
        executable = self.executable()
        status = {
            "id": self.id, "name": self.name, "sdk": "gPhoto2 (USB PTP)",
            "available": bool(executable), "connected": False, "persistent": False,
            "capabilities": dict(self.capabilities),
        }
        if not executable:
            return {**status, "message": "gPhoto2 belum tersedia. Pasang gPhoto2 atau atur EVENT_BOOTH_GPHOTO2."}
        if not probe:
            return {**status, "connected": None, "message": "Pilih untuk memeriksa Sony A6000."}
        try:
            with self.lock:
                port = self.port(executable)
                self.run(executable, "--port", port, "--summary", timeout=5)
        except CameraProviderError as error:
            return {**status, "message": str(error)}
        return {
            **status, "connected": True, "camera": {"model": "ILCE-6000"},
            "message": "Sony A6000 terhubung. Pengambilan foto siap.",
        }

    def capture(self, output_path):
        executable = self.executable()
        if not executable:
            raise CameraProviderError("gPhoto2 belum tersedia untuk Sony A6000.")
        output_path = os.path.abspath(output_path)
        try:
            with self.lock, tempfile.TemporaryDirectory(
                prefix=".sony-a6000-", dir=os.path.dirname(output_path),
            ) as scratch:
                port = self.port(executable)
                self.run(
                    executable, "--port", port, "--capture-image-and-download",
                    "--keep", "--filename", "capture.%C", cwd=scratch, timeout=35,
                )
                for filename in os.listdir(scratch):
                    if os.path.splitext(filename)[1].lower() not in (".jpg", ".jpeg"):
                        continue
                    photo = os.path.join(scratch, filename)
                    try:
                        with Image.open(photo) as image:
                            if image.format not in ("JPEG", "MPO"):
                                continue
                            image.load()
                    except (OSError, Image.DecompressionBombError):
                        continue
                    os.replace(photo, output_path)
                    return output_path
        except OSError as error:
            raise CameraProviderError(f"Gagal menyimpan foto Sony A6000: {error}") from error
        raise CameraProviderError("Sony A6000 tidak mengirim JPEG yang valid. Pilih JPEG atau RAW+JPEG pada kamera.")

    def preview_jpeg(self):
        raise CameraProviderError("Live view tidak tersedia untuk Sony A6000.")

    def apply_settings(self, settings):
        return None

    def close(self):
        pass


class CameraProviderManager:
    def __init__(self, backend_dir):
        self.backend_dir = backend_dir
        self.config_path = os.path.join(
            backend_dir,
            "database",
            PROVIDER_CONFIG_FILENAME,
        )
        executable_suffix = ".exe" if sys.platform == "win32" else ""
        use_fcsdk = bool(os.environ.get("EVENT_BOOTH_CANON_FCSDK_BRIDGE", "").strip()) and not bool(
            os.environ.get("EVENT_BOOTH_CANON_EDSDK_BRIDGE", "").strip()
        )
        canon_command = self._windows_canon_command() if sys.platform == "win32" and not use_fcsdk else None
        self.providers = {
            "canon_edsdk": NativeSdkBridgeProvider(
                "canon_edsdk",
                "Canon EOS",
                "FC.SDK" if use_fcsdk else "Canon EDSDK",
                "EVENT_BOOTH_CANON_FCSDK_BRIDGE" if use_fcsdk else "EVENT_BOOTH_CANON_EDSDK_BRIDGE",
                f"event-booth-canon-edsdk-bridge{executable_suffix}",
                persistent=use_fcsdk or bool(canon_command),
                command_args=canon_command,
                retry_preview=use_fcsdk,
            ),
            "sony_crsdk": NativeSdkBridgeProvider(
                "sony_crsdk",
                "Sony Alpha",
                "Sony Camera Remote SDK",
                "EVENT_BOOTH_SONY_CRSDK_BRIDGE",
                f"event-booth-sony-crsdk-bridge{executable_suffix}",
                persistent=True,
            ),
        }
        if sys.platform == "win32" and os.environ.get("EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE", "").strip():
            self.providers["canon_fcsdk"] = NativeSdkBridgeProvider(
                "canon_fcsdk",
                "Canon EOS (FC.SDK)",
                "FC.SDK",
                "EVENT_BOOTH_BUNDLED_FCSDK_BRIDGE",
                "event-booth-fcsdk-bridge.exe",
                persistent=True,
                retry_preview=True,
            )
        if sys.platform == "darwin":
            self.providers[SonyA6000Provider.id] = SonyA6000Provider()
        self.lock = threading.Lock()
        self.selected = self._load_selected()

    def _windows_canon_command(self):
        if os.environ.get("EVENT_BOOTH_CANON_EDSDK_BRIDGE", "").strip():
            return None
        configured = os.environ.get("EVENT_BOOTH_CANON_EDSDK_DLL", "").strip()
        dll = os.path.abspath(os.path.expanduser(configured)) if configured else os.path.abspath(
            os.path.join(self.backend_dir, "camera-sdk", "EDSDK.dll")
        )
        if not os.path.isfile(dll):
            return None
        command = [sys.executable]
        if not getattr(sys, "frozen", False):
            command.append(os.path.join(os.path.dirname(os.path.dirname(__file__)), "main.py"))
        return [*command, "--canon-edsdk-bridge", dll]

    def _load_selected(self):
        try:
            with open(self.config_path, "r") as file:
                selected = json.load(file).get("selected")
        except (OSError, json.JSONDecodeError):
            selected = None

        return selected if selected in ("webcam", *self.providers.keys()) else "webcam"

    def select(self, provider_id):
        if provider_id not in ("webcam", *self.providers.keys()):
            raise CameraProviderError(f"Provider kamera tidak dikenal: {provider_id}")

        os.makedirs(os.path.dirname(self.config_path), exist_ok=True)

        with self.lock:
            previous_provider = self.providers.get(self.selected)
            if previous_provider and self.selected != provider_id:
                previous_provider.close()

            self.selected = provider_id
            with open(self.config_path, "w") as file:
                json.dump({"selected": provider_id}, file, indent=2)

        return self.status()

    def status(self):
        providers = [
            {
                "id": "webcam",
                "name": "Webcam / USB Streaming",
                "sdk": None,
                "available": True,
                "connected": None,
                "message": "Dikelola oleh WebView atau OpenCV",
            },
            *(
                provider.status(probe=provider_id == self.selected)
                for provider_id, provider in self.providers.items()
            ),
        ]

        return {
            "selected": self.selected,
            "providers": providers,
        }

    def selected_provider(self):
        return self.providers.get(self.selected)

    def reconnect(self):
        provider = self.selected_provider()

        if provider is None:
            return self.status()

        provider.close()
        return self.status()

    def close(self):
        for provider in self.providers.values():
            provider.close()

    def capture(self, output_path):
        provider = self.selected_provider()

        if provider is None:
            return None

        return provider.capture(output_path)

    def preview_jpeg(self):
        provider = self.selected_provider()

        if provider is None:
            return None

        return provider.preview_jpeg()

    def apply_settings(self, settings):
        provider = self.selected_provider()

        if provider is None:
            return None

        return provider.apply_settings(settings)

    def autofocus(self):
        provider = self.selected_provider()
        if not isinstance(provider, NativeSdkBridgeProvider):
            raise CameraProviderError("Kamera terpilih tidak mendukung autofokus live preview.")
        return provider.autofocus()
