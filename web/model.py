"""Load the existing COVIDx CT-3A export and explain one slice."""

import base64
import csv
import hashlib
import io
import json
import warnings
import zipfile
from functools import lru_cache
from pathlib import Path
from random import choice
from threading import Lock

import joblib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, UnidentifiedImageError


ROOT = Path(__file__).resolve().parents[1] / "COVIDx_CT3A"
REPORTS = ROOT / "runs" / "v1" / "comparison" / "full"
LABELS = {"Normal": "Bình thường", "Pneumonia": "Viêm phổi", "COVID-19": "COVID-19"}
SIZE, TILE = 224, 32
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
INFERENCE_LOCK = Lock()


class InvalidImage(ValueError):
    pass


def _read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def selection():
    return _read_json(REPORTS / "selection.json")


def project_stats():
    chosen = selection()
    test = _read_json(REPORTS / "test_metrics.json")
    return {
        "model": chosen["winner"],
        "step": chosen["best_epoch"],
        "validation_f1": chosen["validation_macro_f1"],
        "test_f1": test["macro_f1"],
        "test_accuracy": test["accuracy"],
        "test_images": test["images"],
    }


def evaluation_report():
    test = _read_json(REPORTS / "test_metrics.json")
    tables = {}
    for split in ("validation", "test"):
        with (REPORTS / f"{split}_comparison.csv").open(encoding="utf-8-sig", newline="") as report:
            tables[split] = {
                row["model"]: {"macro_f1": float(row["macro_f1"]), "accuracy": float(row["accuracy"])}
                for row in csv.DictReader(report)
            }
    return {
        "selected": selection()["winner"],
        "models": [
            {"model": name, "validation": scores, "test": tables["test"][name]}
            for name, scores in tables["validation"].items()
        ],
        "per_class": [
            {"label": label, **test["per_class"][code]} for code, label in LABELS.items()
        ],
        "confusion_matrix": test["confusion_matrix"],
    }


def png_bytes(image):
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def png_url(image):
    return "data:image/png;base64," + base64.b64encode(png_bytes(image)).decode("ascii")


@lru_cache(maxsize=1)
def sample_catalog():
    comparison = selection()["comparison"]
    shared = ROOT / "shared" / "full"
    pattern = f'*/{comparison["feature_dir"]}/{comparison["data"]}/latency_samples_*.zip'
    archive = next(iter(sorted(shared.glob(pattern))), None)
    if archive is None:
        raise FileNotFoundError("No sample image archive.")
    with zipfile.ZipFile(archive) as bundle:
        members = [name for name in bundle.namelist() if name.lower().endswith((".jpg", ".jpeg", ".png"))]
    if not members:
        raise FileNotFoundError("No sample images in the archive.")
    preferred = "NCP_61_1256_0031.png"
    return archive, tuple(sorted(members, key=lambda name: (name != preferred, name)))


@lru_cache(maxsize=12)
def sample_bytes(index=0):
    archive, filenames = sample_catalog()
    with zipfile.ZipFile(archive) as bundle:
        return png_bytes(decode_image(bundle.read(filenames[index])))


@lru_cache(maxsize=1)
def sample_labels():
    archive, filenames = sample_catalog()
    manifest = archive.with_name("sample_labels.csv")
    if not manifest.is_file():
        manifest = archive.parents[2] / "val.csv"
    if not manifest.is_file():
        return {}
    names = set(filenames)
    code_for_label = dict(enumerate(LABELS))
    with manifest.open(encoding="utf-8-sig", newline="") as table:
        return {
            row["filename"]: code_for_label[int(row["label"])]
            for row in csv.DictReader(table) if row["filename"] in names
        }


def select_sample(shuffle, previous, label=None):
    _, filenames = sample_catalog()
    known_labels = sample_labels()
    candidates = [i for i, name in enumerate(filenames) if label is None or known_labels.get(name) == label]
    if not candidates:
        raise FileNotFoundError("No sample image for this label.")
    if shuffle:
        alternatives = [i for i in candidates if i != previous]
        index = choice(alternatives or candidates)
    else:
        index = candidates[0]
    return index, sample_bytes(index), known_labels.get(filenames[index])


def decode_image(payload):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(payload), formats=("PNG", "JPEG")) as image:
                if image.width < 64 or image.height < 64 or max(image.size) > 4096:
                    raise InvalidImage("Ảnh cần có kích thước từ 64 đến 4.096 pixel mỗi chiều.")
                if getattr(image, "n_frames", 1) != 1:
                    raise InvalidImage("Hãy chọn tệp chứa một ảnh tĩnh.")
                rgb = image.convert("RGB")
                # Create a pixel-only image so preview data carries no uploaded metadata.
                return Image.frombytes("RGB", rgb.size, rgb.tobytes())
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as error:
        raise InvalidImage("Kích thước ảnh vượt giới hạn.") from error
    except (UnidentifiedImageError, OSError, SyntaxError) as error:
        raise InvalidImage("Không đọc được ảnh. Hãy chọn ảnh PNG hoặc JPEG hợp lệ.") from error


def model_crop(image):
    # PIL equivalent of the exported EfficientNet-B0 weights transforms.
    width, height = image.size
    short = min(width, height)
    resized = image.resize((256 * width // short, 256 * height // short), Image.Resampling.BICUBIC)
    left = round((resized.width - SIZE) / 2)
    top = round((resized.height - SIZE) / 2)
    return resized.crop((left, top, left + SIZE, top + SIZE))


class SliceModel:
    def __init__(self, path, expected_hash):
        import sklearn
        import torch

        with path.open("rb") as file:
            if hashlib.file_digest(file, "sha256").hexdigest() != expected_hash:
                raise ValueError("The demo bundle differs from selection.json.")
        torch.set_num_threads(2)
        self.torch = torch
        with zipfile.ZipFile(path) as bundle:
            versions = dict(line.split("==", 1) for line in bundle.read("requirements.txt").decode().splitlines()
                            if "==" in line)
            if sklearn.__version__ != versions["scikit-learn"]:
                raise ValueError(f'This bundle requires scikit-learn=={versions["scikit-learn"]}.')
            self.info = json.loads(bundle.read("metadata.json"))
            self.classifier = joblib.load(io.BytesIO(bundle.read("classifier.joblib")))
            self.extractor = torch.jit.load(io.BytesIO(bundle.read("efficientnet_b0.ts")), map_location="cpu").eval()
        self.codes = [self.info["labels"][str(int(index))] for index in self.classifier.classes_]

    def scores(self, images):
        inputs = np.stack([np.asarray(image, dtype=np.float32) for image in images]) / 255
        inputs = ((inputs - MEAN) / STD).transpose(0, 3, 1, 2).copy()
        with self.torch.inference_mode():
            vectors = self.extractor(self.torch.from_numpy(inputs)).numpy()
        return self.classifier.predict_proba(vectors)

    def predict(self, image):
        crop = model_crop(image)
        base = self.scores([crop])[0]
        top = int(np.argmax(base))
        code = self.codes[top]
        blurred = crop.filter(ImageFilter.GaussianBlur(radius=11))
        boxes = [(x, y, x + TILE, y + TILE) for y in range(0, SIZE, TILE) for x in range(0, SIZE, TILE)]
        variants = []
        for box in boxes:
            altered = crop.copy()
            altered.paste(blurred.crop(box), box)
            variants.append(altered)
        masked_scores = np.concatenate([self.scores(variants[i:i + 8])[:, top]
                                        for i in range(0, len(variants), 8)])
        drops = np.maximum(base[top] - masked_scores, 0)
        strongest = int(np.argmax(drops))
        peak = float(drops[strongest])
        region = None
        overlay = None
        if peak >= 0.005:
            box = boxes[strongest]
            region = {
                "column": box[0] // TILE + 1,
                "row": box[1] // TILE + 1,
                "score_after": float(masked_scores[strongest]),
            }
            overlay = attribution_overlay(crop, drops, peak, box)
        return {
            "label": LABELS[code],
            "code": code,
            "scores": [{"label": LABELS[name], "code": name, "score": float(score)}
                       for name, score in zip(self.codes, base, strict=True)],
            "image": png_url(crop),
            "heatmap": png_url(overlay) if overlay is not None else None,
            "peak_drop": peak,
            "strongest_region": region,
        }


def attribution_overlay(crop, drops, peak, box):
    tiles = Image.fromarray((drops.reshape(SIZE // TILE, SIZE // TILE) / peak * 255).astype(np.uint8))
    heat = np.asarray(tiles.resize((SIZE, SIZE), Image.Resampling.BILINEAR), dtype=np.float32) / 255
    rgba = np.empty((SIZE, SIZE, 4), dtype=np.uint8)
    rgba[..., 0] = 255
    rgba[..., 1] = 97 + 96 * heat
    rgba[..., 2] = 48
    rgba[..., 3] = np.maximum(heat - 0.12, 0) * 205
    overlay = Image.alpha_composite(crop.convert("RGBA"), Image.fromarray(rgba))
    left, top, right, bottom = box
    draw = ImageDraw.Draw(overlay)
    draw.rectangle((left, top, right - 1, bottom - 1), outline="#0f1e32", width=3)
    draw.rectangle((left + 1, top + 1, right - 2, bottom - 2), outline="white")
    return overlay


@lru_cache(maxsize=1)
def loaded_model():
    return SliceModel(REPORTS / "web_model.zip", selection()["bundle_sha256"])


def analyze(payload):
    image = decode_image(payload)
    with INFERENCE_LOCK:
        return loaded_model().predict(image)
