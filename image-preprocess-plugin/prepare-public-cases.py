"""Prepare a fixed, 60-image B1 manifest from three published datasets."""

import argparse
import hashlib
import json
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from random import Random

import pyarrow.parquet as pq
import requests
from PIL import Image


SEED = 20261201
COUNT = 20
CHARTQA = "https://huggingface.co/datasets/ahmed-masry/ChartQA/resolve/af8b6f5c08c95085271561c2a3f9d15f2b5a9031/data"
AI2D = "https://huggingface.co/datasets/lmms-lab-encoder/ai2d/resolve/c83a9b9692933aff8349157c88a413df9d02c4e5/data"
TEXTVQA = "https://dl.fbaipublicfiles.com/textvqa/data/TextVQA_0.5.1_val.json"
OPEN_IMAGES = "https://open-images-dataset.s3.amazonaws.com/train"
EXTENSIONS = {"PNG": ".png", "JPEG": ".jpg", "WEBP": ".webp"}


def download(cache, name, url):
    path = cache / name
    if path.is_file():
        return path
    temporary = path.with_suffix(path.suffix + ".part")
    with requests.get(url, stream=True, timeout=(15, 60)) as response:
        response.raise_for_status()
        with temporary.open("wb") as output:
            for page in response.iter_content(chunk_size=1024 * 1024):
                output.write(page)
    temporary.replace(path)
    return path


def prepare_case(dataset, number, image, question, answers, source, images):
    case_id = f"{dataset}-{number:02d}"
    with Image.open(BytesIO(image)) as decoded:
        extension = EXTENSIONS[decoded.format]
        decoded.verify()
    filename = case_id + extension
    (images / filename).write_bytes(image)
    return {
        "id": case_id,
        "image": "images/" + filename,
        "question": question,
        "answers": answers,
        "source": {
            "dataset": dataset,
            **source,
            "sha256": hashlib.sha256(image).hexdigest(),
        },
    }


def shuffled(rows):
    rows = list(enumerate(rows))
    Random(SEED).shuffle(rows)
    return rows


def chartqa(cache, images):
    url = f"{CHARTQA}/test-00000-of-00001.parquet"
    rows = pq.read_table(download(cache, "chartqa-test.parquet", url)).to_pylist()
    chosen = []
    seen = set()
    for annotation in ("human", "augmented"):
        count = 0
        for index, row in shuffled(rows):
            if row["type"] != annotation or row["imgname"] in seen or not row["label"].strip():
                continue
            source = {"split": "test", "row": index, "imageId": row["imgname"], "annotation": annotation, "url": url}
            chosen.append(prepare_case("chartqa", len(chosen) + 1, row["image"], row["query"], [row["label"]], source, images))
            seen.add(row["imgname"])
            count += 1
            if count == COUNT // 2:
                break
        if count != COUNT // 2:
            raise RuntimeError(f"ChartQA has insufficient distinct {annotation} images.")
    return chosen


def ai2d(cache, images):
    rows = []
    for shard in range(2):
        url = f"{AI2D}/test-{shard:05d}-of-00002.parquet"
        path = download(cache, f"ai2d-test-{shard}.parquet", url)
        rows.extend((url, index, row) for index, row in enumerate(pq.read_table(path).to_pylist()))
    chosen = []
    seen = set()
    letters = "ABCD"
    for _, (url, index, row) in shuffled(rows):
        image = row["image"]
        if image["path"] in seen:
            continue
        options = "\n".join(f"{key}. {option}" for key, option in zip(letters, row["options"], strict=True))
        question = row["question"].strip() + "\n" + options + "\nReply with the option letter A, B, C, or D."
        source = {"split": "test (LMMs-Lab packaging)", "row": index, "imageId": image["path"], "url": url}
        chosen.append(prepare_case("ai2d", len(chosen) + 1, image["bytes"], question, [letters[int(row["answer"])]], source, images))
        seen.add(image["path"])
        if len(chosen) == COUNT:
            return chosen
    raise RuntimeError("AI2D has insufficient distinct diagrams.")


def fetch_text_image(image_id):
    url = f"{OPEN_IMAGES}/{image_id}.jpg"
    response = requests.get(url, timeout=(10, 25))
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return url, response.content


def textvqa(cache, images):
    annotations = json.loads(download(cache, "textvqa-val.json", TEXTVQA).read_text(encoding="utf8"))["data"]
    groups = defaultdict(list)
    for annotation in annotations:
        if any(answer.strip() for answer in annotation["answers"]):
            groups[annotation["image_id"]].append(annotation)
    rng = Random(SEED)
    image_ids = sorted(groups)
    rng.shuffle(image_ids)
    chosen = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        for offset in range(0, len(image_ids), 8):
            batch = image_ids[offset:offset + 8]
            for image_id, asset in zip(batch, pool.map(fetch_text_image, batch), strict=True):
                if asset is None:
                    print(f"TextVQA image unavailable: {image_id}", flush=True)
                    continue
                url, image = asset
                row = rng.choice(groups[image_id])
                answers = list(dict.fromkeys(answer for answer in row["answers"] if answer.strip()))
                source = {"split": "validation v0.5.1", "questionId": row["question_id"],
                          "imageId": image_id, "url": url, "annotations": TEXTVQA}
                chosen.append(prepare_case("textvqa", len(chosen) + 1, image, row["question"], answers, source, images))
                if len(chosen) == COUNT:
                    return chosen
    raise RuntimeError("TextVQA has insufficient available validation images.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    images = args.output / "images"
    images.mkdir(parents=True, exist_ok=False)
    prepared = []
    for prepare in (chartqa, textvqa, ai2d):
        group = prepare(args.cache, images)
        print(f"{prepare.__name__}: {len(group)} distinct images", flush=True)
        prepared.append(group)
    cases = [case for group in zip(*prepared, strict=True) for case in group]
    if len({case["source"]["sha256"] for case in cases}) != len(cases):
        raise RuntimeError("The sampled manifest contains duplicate image bytes.")
    (args.output / "cases.json").write_text(json.dumps(cases, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    print(f"Prepared {len(cases)} cases in {args.output}", flush=True)


if __name__ == "__main__":
    main()
