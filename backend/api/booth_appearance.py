"""Persistent photobooth UI appearance, independent of print/composite settings."""
import base64
import binascii
import io
import json
import os
from pathlib import Path
import re
import tempfile
import threading
import uuid

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from PIL import Image, ImageOps
from starlette.concurrency import run_in_threadpool

THEMES = {"default", "elegant", "pink", "floral", "custom"}
DISPLAY_ORIENTATIONS = ("landscape", "portrait")
ASSET_NAME = re.compile(r"booth_background_[0-9a-f]{32}\.jpg")
SCREEN_TEXT_KEY = re.compile(r"[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*")
MAX_REQUEST_BYTES = 12 * 1024 * 1024
MAX_IMAGE_BYTES = 8 * 1024 * 1024
DEFAULT = {"theme": "default", "dim": 35, "image_filename": None, "display_orientation": "landscape"}
SCREEN_STYLE_RANGES = {
    "font_size": (8, 160), "letter_spacing": (-5, 30), "line_height": (0.8, 3),
    "width": (12, 1800), "height": (12, 1800), "padding": (0, 120), "opacity": (20, 100),
    "border_width": (0, 24), "border_radius": (0, 120),
}
SCREEN_STYLE_OPTIONS = {
    "font": ("system", "arial", "verdana", "trebuchet", "georgia", "times", "palatino", "courier", "impact", "script"),
    "font_weight": (300, 400, 500, 600, 700, 800, 900), "font_style": ("normal", "italic"),
    "align": ("left", "center", "right"), "text_case": ("none", "uppercase", "lowercase", "capitalize"),
    "decoration": ("none", "underline", "line-through"), "fit": ("contain", "cover", "fill", "scale-down"),
}
SCREEN_STYLE_COLORS = {"color", "background_color", "border_color"}
HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}")


def validate_dim(value):
    if type(value) is not int or not 0 <= value <= 85:
        raise ValueError("Kegelapan harus bilangan bulat 0–85")
    return value


def validate_screen_style(value):
    if not isinstance(value, dict):
        raise ValueError("Gaya elemen harus berupa objek")
    for key, setting in value.items():
        if key in SCREEN_STYLE_RANGES:
            low, high = SCREEN_STYLE_RANGES[key]
            valid = type(setting) in (int, float) and low <= setting <= high
        elif key in SCREEN_STYLE_OPTIONS:
            valid = setting in SCREEN_STYLE_OPTIONS[key]
        elif key in SCREEN_STYLE_COLORS:
            valid = isinstance(setting, str) and (HEX_COLOR.fullmatch(setting) or (key == "background_color" and setting == "transparent"))
        else:
            valid = key == "hidden" and type(setting) is bool
        if not valid:
            raise ValueError("Nilai gaya elemen photobooth tidak valid")


def validate_screen_items(value, *, allow_text):
    if not isinstance(value, dict) or len(value) > 220:
        raise ValueError("Pengaturan elemen photobooth tidak valid")
    allowed = {"x", "y", "style", "text"} if allow_text else {"x", "y", "style"}
    for key, item in value.items():
        if (not isinstance(key, str) or len(key) > 64 or not SCREEN_TEXT_KEY.fullmatch(key)
                or not isinstance(item, dict) or set(item) - allowed):
            raise ValueError("Elemen photobooth tidak valid")
        if "text" in item and (not isinstance(item["text"], str) or not item["text"].strip()
                               or len(item["text"]) > 300):
            raise ValueError("Isi tulisan harus berisi 1–300 karakter")
        if "text" in item:
            try:
                item["text"].encode("utf-8")
            except UnicodeEncodeError as error:
                raise ValueError("Tulisan memuat karakter yang tidak valid") from error
        for axis in ("x", "y"):
            offset = item.get(axis, 0)
            if type(offset) not in (int, float) or not 0 <= offset <= 100:
                raise ValueError("Posisi tulisan berada di luar batas")
        if "style" in item:
            validate_screen_style(item["style"])
    return value


def validate_orientation_designs(value):
    if not isinstance(value, dict) or set(value) - set(DISPLAY_ORIENTATIONS):
        raise ValueError("Orientasi desain harus portrait atau landscape")
    for design in value.values():
        if not isinstance(design, dict) or set(design) - {"screen_text", "screen_elements"}:
            raise ValueError("Desain orientasi tidak valid")
        for field, items in design.items():
            validate_screen_items(items, allow_text=field == "screen_text")
    return value


def validate_appearance_group(field, items):
    if field == "screen_elements" and isinstance(items, dict) and any(mode in items for mode in DISPLAY_ORIENTATIONS):
        if set(items) - set(DISPLAY_ORIENTATIONS):
            raise ValueError("Orientasi elemen harus portrait atau landscape")
        return {mode: validate_screen_items(group, allow_text=False) for mode, group in items.items()}
    return validate_screen_items(items, allow_text=field == "screen_text")


def canonical_image(data):
    if not isinstance(data, str):
        raise ValueError("Gambar JPG/PNG wajib diisi")
    if data.startswith("data:"):
        header, separator, data = data.partition(",")
        if not separator or header not in ("data:image/jpeg;base64", "data:image/png;base64"):
            raise ValueError("Gambar harus JPG atau PNG")
    if len(data) > 4 * ((MAX_IMAGE_BYTES + 2) // 3):
        raise ValueError("Gambar maksimal 8 MiB")
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error) as error:
        raise ValueError("Data gambar tidak valid") from error
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise ValueError("Gambar maksimal 8 MiB")
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.format not in ("JPEG", "PNG"):
                raise ValueError("Gambar harus JPG atau PNG")
            if source.width * source.height > 24_000_000:
                raise ValueError("Gambar maksimal 24 juta piksel")
            source.load()
            oriented = ImageOps.exif_transpose(source)
            rgba = oriented.convert("RGBA")
            image = Image.new("RGB", rgba.size, "white")
            image.paste(rgba, mask=rgba.getchannel("A"))
            image.thumbnail((4096, 4096), Image.Resampling.LANCZOS)
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=90)
            return output.getvalue()
    except ValueError:
        raise
    except (OSError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValueError("Gambar tidak dapat dibaca") from error


class BoothAppearanceStore:
    def __init__(self, directory):
        self.directory = Path(directory)
        self.config_path = self.directory / "booth_appearance.json"
        self.lock = threading.RLock()

    def _load(self):
        try:
            value = json.loads(self.config_path.read_text(encoding="utf-8"))
            if not isinstance(value, dict) or value.get("theme") not in THEMES:
                return dict(DEFAULT)
            validate_dim(value.get("dim"))
            name = value.get("image_filename")
            if name is not None:
                if not isinstance(name, str) or not ASSET_NAME.fullmatch(name):
                    return dict(DEFAULT)
                path = self.directory / name
                if path.is_symlink():
                    return dict(DEFAULT)
                with Image.open(path) as image:
                    if image.format != "JPEG" or image.width * image.height > 24_000_000:
                        return dict(DEFAULT)
                    image.load()
            if value["theme"] == "custom" and name is None:
                return dict(DEFAULT)
            orientation = value.get("display_orientation")
            result = {"theme": value["theme"], "dim": value["dim"], "image_filename": name,
                      "display_orientation": orientation if orientation in DISPLAY_ORIENTATIONS else DEFAULT["display_orientation"]}
            for field in ("screen_text", "screen_elements"):
                try:
                    items = validate_appearance_group(field, value.get(field, {}))
                    if items:
                        result[field] = items
                except ValueError:
                    continue
            designs = value.get("orientation_designs")
            if isinstance(designs, dict):
                validated = {}
                for mode in DISPLAY_ORIENTATIONS:
                    if mode in designs:
                        try:
                            validated.update(validate_orientation_designs({mode: designs[mode]}))
                        except ValueError:
                            continue
                if validated:
                    result["orientation_designs"] = validated
            return result
        except (OSError, ValueError, TypeError, SyntaxError, Image.DecompressionBombError):
            return dict(DEFAULT)

    @staticmethod
    def _response(value):
        name = value["image_filename"]
        response = {"theme": value["theme"], "dim": value["dim"], "display_orientation": value["display_orientation"],
                    "image_url": f"/watermark-files/{name}" if name else None, "has_image": bool(name)}
        for field in ("screen_text", "screen_elements", "orientation_designs"):
            if value.get(field):
                response[field] = value[field]
        return response

    def get(self):
        with self.lock:
            return self._response(self._load())

    def _atomic_write(self, path, raw):
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.directory, prefix=".booth_appearance_", delete=False) as file:
                temporary = Path(file.name)
                file.write(raw)
                file.flush()
                os.fsync(file.fileno())
            os.replace(temporary, path)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)

    def _save(self, value):
        self._atomic_write(self.config_path, json.dumps(value).encode("utf-8"))
        return self._response(value)

    def save(self, payload):
        if not isinstance(payload, dict) or set(payload) - {
            "theme", "dim", "display_orientation", "screen_text", "screen_elements", "orientation_designs"
        }:
            raise ValueError("Pengaturan tampilan tidak valid")
        theme = payload.get("theme")
        if not isinstance(theme, str) or theme not in THEMES:
            raise ValueError("Tema tidak valid")
        dim = validate_dim(payload.get("dim", 35))
        with self.lock:
            current = self._load()
            orientation = payload.get("display_orientation", current["display_orientation"])
            if orientation not in DISPLAY_ORIENTATIONS:
                raise ValueError("Orientasi tampilan harus portrait atau landscape")
            if theme == "custom" and not current["image_filename"]:
                raise ValueError("Unggah gambar terlebih dahulu")
            updated = {**current, "theme": theme, "dim": dim, "display_orientation": orientation}
            for field in ("screen_text", "screen_elements"):
                if field in payload:
                    updated[field] = validate_appearance_group(field, payload[field])
            if "orientation_designs" in payload:
                designs = dict(current.get("orientation_designs", {}))
                for mode, design in validate_orientation_designs(payload["orientation_designs"]).items():
                    designs[mode] = {**designs.get(mode, {}), **design}
                updated["orientation_designs"] = designs
            return self._save(updated)

    def upload(self, payload):
        if not isinstance(payload, dict) or set(payload) - {"data_base64", "dim"}:
            raise ValueError("Pengaturan unggahan tidak valid")
        dim = validate_dim(payload.get("dim", 35))
        raw = canonical_image(payload.get("data_base64"))
        with self.lock:
            current = self._load()
            name = f"booth_background_{uuid.uuid4().hex}.jpg"
            path = self.directory / name
            try:
                self._atomic_write(path, raw)
                return self._save({**current, "theme": "custom", "dim": dim, "image_filename": name})
            except OSError:
                path.unlink(missing_ok=True)
                raise


def create_booth_appearance_router(directory, read_bounded_json):
    store = BoothAppearanceStore(directory)
    router = APIRouter()

    @router.get("/photobooth/appearance")
    def get_appearance():
        return store.get()

    async def mutate(request, operation, maximum):
        try:
            payload = await read_bounded_json(request, maximum)
            return await run_in_threadpool(operation, payload)
        except ValueError as error:
            return JSONResponse(status_code=400, content={"message": str(error)})
        except OSError:
            return JSONResponse(status_code=500, content={"message": "Gagal menyimpan tampilan. Periksa penyimpanan lalu coba lagi."})

    @router.post("/photobooth/appearance")
    async def save_appearance(request: Request):
        return await mutate(request, store.save, 1024 * 1024)

    @router.post("/photobooth/appearance/image")
    async def upload_appearance(request: Request):
        return await mutate(request, store.upload, MAX_REQUEST_BYTES)

    return router
