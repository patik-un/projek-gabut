# Canon and Sony Camera SDK Integration

Event Booth Studio supports these camera providers:

- `webcam`: WebView `getUserMedia` with OpenCV fallback.
- `canon_edsdk`: Canon EOS Digital SDK bridge.
- `sony_crsdk`: Sony Camera Remote SDK bridge.
- `sony_a6000`: Sony A6000 via USB PTP and gPhoto2 on macOS.

Canon EDSDK and Sony Camera Remote SDK are proprietary downloads and are not
redistributed with this repository. Build one native bridge executable per SDK,
then configure its absolute path:

```text
EVENT_BOOTH_CANON_EDSDK_BRIDGE=/path/to/event-booth-canon-edsdk-bridge
EVENT_BOOTH_SONY_CRSDK_BRIDGE=/path/to/event-booth-sony-crsdk-bridge
```

On Windows, use the corresponding `.exe` paths. The bridge may be a thin CLI
client to a persistent native camera service so the SDK session and live view
remain open between commands.

## Canon EDSDK on Windows

The bundled Windows x64 backend can act as the Canon EOS bridge. Obtain the
official Windows x64 EDSDK package from the
[Canon developer site](https://asia.canon/en/campaign/developerresources/sdk).
Keep `EDSDK.dll` and its matching runtime DLLs together. Set the Windows user
environment variable `EVENT_BOOTH_CANON_EDSDK_DLL` to the absolute path of
`EDSDK.dll`, then fully restart Event Booth Studio. The backend also looks for
`camera-sdk/EDSDK.dll` inside its data directory. An explicit
`EVENT_BOOTH_CANON_EDSDK_BRIDGE` still selects a custom bridge.

Connect the EOS 600D over USB, close EOS Utility if it is using the camera,
and select **Canon EOS** in **Admin → Kamera**. For a capture test, use JPEG
or RAW+JPEG in the camera's image quality menu. The bridge transfers a JPEG
to the backend with Canon's Save to Host mode.

Use **Admin → Kamera** or **Pengaturan Kamera** on the capture screen in
Photobooth Admin mode to apply ISO, shutter speed, aperture, and white balance.
For shutter speed and aperture together, set the camera dial to M. Supported
values depend on the camera, lens, and shooting mode. The application reports
which controls the camera accepted.

## FC.SDK live view

On Windows builds with the bundled FC.SDK bridge, connect one Canon camera over
USB, close EOS Utility, and select **Canon EOS (FC.SDK)** in **Admin → Kamera**.
The bundled bridge includes its .NET runtime and uses the Windows Portable
Devices driver. **Canon EOS** is also available for existing EDSDK setups.


The FC.SDK bridge uses USB on macOS and Windows Portable Devices on Windows.
It supports live view, JPEG capture, exposure and white balance controls, and
tap-to-focus on models that advertise live-view autofocus. Set the camera to
JPEG or RAW+JPEG. The bridge clears
leftover host transfers before the next shot and retries transient
`DeviceBusy` responses on camera preparation, without repeating the shutter action.

With .NET 10 and a checkout of the [FC.SDK v4.0 source](https://github.com/SharpAstro/FC.SDK/tree/v4.0),
build the bridge using an absolute path to that checkout:

```sh
dotnet publish backend/camera/native/fcsdk/EventBooth.FcBridge.csproj -c Release \
  -p:FcSdkSource=/path/to/FC.SDK -o /path/to/fcsdk-bridge
```

Set `EVENT_BOOTH_CANON_FCSDK_BRIDGE` to the resulting
`event-booth-fcsdk-bridge` executable (`.exe` on Windows) before launching
Event Booth Studio. The **Canon EOS** provider uses this bridge when an explicit
`EVENT_BOOTH_CANON_EDSDK_BRIDGE` is absent. On macOS the bridge uses
`libusb-1.0` from Homebrew, or an absolute path in `EVENT_BOOTH_FCSDK_LIBUSB`.
Start a new preview after reconnecting if the stream has already exhausted its
retry attempts.

## Bridge Protocol

The backend starts the configured executable, writes one JSON request to stdin,
and expects one JSON response on stdout. Diagnostic logs must go to stderr.

Every request contains:

```json
{"protocol_version": 1, "command": "status"}
```

Persistent bridges are started with `--server`. In server mode, the bridge must
read and respond to one JSON object per line, flush stdout after every response,
and keep diagnostic logs on stderr. The backend enforces per-command timeouts
and restarts a bridge that stops responding.

Supported commands:

### `status`

Open or inspect the SDK camera connection.

```json
{
  "success": true,
  "connected": true,
  "message": "Camera connected",
  "camera": {"model": "EOS R6 Mark II"},
  "capabilities": {"preview": true, "capture": true, "settings": true}
}
```

### `preview`

Return one JPEG live-view frame.

```json
{"success": true, "image_base64": "<base64 JPEG>"}
```

### `capture`

Trigger the physical shutter and download the full-resolution JPEG to the exact
requested path.

Request:

```json
{"protocol_version": 1, "command": "capture", "output_path": "/absolute/capture.jpg"}
```

Response:

```json
{"success": true, "output_path": "/absolute/capture.jpg"}
```

### `settings`

Apply supported camera settings. Unsupported settings should be ignored or
returned as a clear error.

```json
{
  "protocol_version": 1,
  "command": "settings",
  "settings": {"CAP_PROP_EXPOSURE": 0, "CAP_PROP_WHITE_BALANCE_BLUE_U": 5600}
}
```

Errors use:

```json
{"success": false, "message": "Camera is not connected"}
```

## Local Mock Test

The bundled mock bridge verifies the application flow without vendor SDKs:

```bash
chmod +x backend/camera/mock_sdk_bridge.py
EVENT_BOOTH_CANON_EDSDK_BRIDGE="$PWD/backend/camera/mock_sdk_bridge.py" \
  backend/.venv/bin/python -m uvicorn api.server:app --app-dir backend
```

Select `Canon EOS` from Admin > Kamera. Replace the mock path with the compiled
Canon or Sony bridge before using real hardware.

## Sony Camera Remote SDK on macOS

The bundled vendor runtime is based on Sony Camera Remote SDK
`v2.02.00_20260610a` supplied for this project.

The Sony SDK bridge source and runtime are located in:

```text
backend/camera/native/sony
```

Build it with:

```bash
backend/camera/native/sony/build.sh
```

The Tauri production build runs `npm run prepare:camera-bridges`, bundles the
universal `arm64`/`x86_64` bridge, and configures the backend automatically.
Connect the camera over USB and enable its Remote Shooting / PC Remote mode.
Set the camera image format to JPEG or RAW+JPEG so captures can be downloaded
into the photobooth flow. The bundled Sony bridge and macOS app require macOS
12.1 or newer.

## Sony A6000 via USB on macOS

Install gPhoto2 with `brew install gphoto2`. Event Booth Studio searches PATH
and the standard Homebrew paths. Use `EVENT_BOOTH_GPHOTO2` to set an explicit
path to the executable.

Set the camera's USB connection to **PC Remote** and its image quality to
**JPEG** or **RAW+JPEG**. Close Imaging Edge Remote before choosing
**Sony A6000 (USB)** in **Admin → Kamera → Jenis kamera**. The app can trigger
the shutter manually or using the booth countdown. This provider transfers
the JPEG into the session. Live view and camera settings are unavailable.
