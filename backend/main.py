import threading
import time
import signal
import sys
import os
import subprocess
import atexit

# Pastikan folder backend sentiasa ada dalam sys.path supaya semua modul lokal
# (termasuk `api`, `detect`, `queue_db`, dll.) boleh diimport tanpa mengira
# dari mana skrip ini dijalankan.
_BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

if __name__ == "__main__" and sys.argv[1:2] == ["--canon-edsdk-bridge"]:
    from camera.canon_edsdk import main as run_canon_bridge

    raise SystemExit(run_canon_bridge(sys.argv[2:]))

from parent_guard import managed_parent_alive
from runtime_logging import configure_console_output

configure_console_output()

system_running = True
api_process = None
api_server = None
api_thread = None


def signal_handler(sig, frame):
    global system_running
    print("\n🛑 Stopping system...")
    system_running = False
    cleanup_api_server()
    raise SystemExit(0)


signal.signal(signal.SIGINT, signal_handler)
signal.signal(signal.SIGTERM, signal_handler)


def cleanup_api_server():
    global api_process, api_server

    if api_server is not None:
        print("🛑 Stopping API server...")
        api_server.should_exit = True
        api_server = None

    if api_process is None:
        return

    if api_process.poll() is not None:
        api_process = None
        return

    print("🛑 Stopping API server...")
    api_process.terminate()

    try:
        api_process.wait(timeout=5)
        print("✅ API server stopped")
    except subprocess.TimeoutExpired:
        api_process.kill()
        api_process.wait()
        print("✅ API server killed")

    api_process = None


atexit.register(cleanup_api_server)


def start_api_server():
    global api_server, api_thread
    import uvicorn
    from api.server import app as fastapi_app

    api_port = os.environ.get("EVENT_BOOTH_BACKEND_PORT", "8000")

    config = uvicorn.Config(
        fastapi_app,
        host="127.0.0.1",
        port=int(api_port),
        log_level="info",
    )
    api_server = uvicorn.Server(config)
    api_thread = threading.Thread(
        target=api_server.run,
        daemon=True,
    )
    api_thread.start()
    print("✅ API server aktif")


def main():
    global system_running
    from instance_lock import InstanceAlreadyRunningError, acquire_instance_lock
    from runtime_paths import get_backend_dir
    parent_pid = os.environ.get("EVENT_BOOTH_PARENT_PID")
    if not managed_parent_alive(parent_pid):
        raise RuntimeError("Proses aplikasi induk sudah berhenti")
    try:
        instance_lock = acquire_instance_lock(get_backend_dir(__file__))
    except InstanceAlreadyRunningError as error:
        print(error, file=sys.stderr)
        return 1

    atexit.unregister(cleanup_api_server)
    atexit.register(instance_lock.close)
    atexit.register(cleanup_api_server)

    from detect.detect import start_detector
    from queue_db import cancel_app_update, start_upload_worker

    cancel_app_update()
    print("🚀 AUTO PHOTO SYSTEM STARTING...")

    start_api_server()

    start_upload_worker(worker_count=1)
    print("✅ Upload worker aktif")

    detector_thread = threading.Thread(
        target=start_detector,
        daemon=True
    )
    detector_thread.start()

    print("✅ Detector aktif")

    try:
        while system_running:
            if not managed_parent_alive(parent_pid):
                print("🛑 Aplikasi induk berhenti; menutup backend sesi ini...")
                break
            time.sleep(1)

    except Exception as e:
        print(f"❌ Main crash: {e}")

    finally:
        system_running = False
        print("🧹 System shutdown complete")


if __name__ == "__main__":
    raise SystemExit(main())
