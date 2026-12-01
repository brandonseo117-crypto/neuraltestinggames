"""Copy a small subset of gamedata/ (same folder layout) for sharing or demos.

For a sample of neurons (same number from V1, V4 and IT, always including the
warm-up example neurons from game.js), this copies:
  - the neuron's full response file (.npy, all ~702 values: the tuning curve)
  - images, with their original file names: the 9 strongest and 6 weakest
    (all Who Fired? needs) plus --spread more spread evenly across the whole
    response range, for Brain Snake. With --all-images, every image instead.

The result is a drop-in gamedata/ folder: put it in the project root and run
    python tools/build_index.py
and the game works as usual, just with fewer neurons.

Run from the project root (after tools/build_index.py has made neurons.json):
    python tools/make_sample_gamedata.py --out <folder>          # 20 per region
    python tools/make_sample_gamedata.py --out <folder> --per-region 10
    python tools/make_sample_gamedata.py --out <folder> --per-region 3 --all-images
Sizes are roughly 30 KB per image: 20 neurons per region with --spread 25 is
~50 MB; --all-images is ~21 MB per neuron (3 per region ~ 190 MB).
The subset is written to <folder>/gamedata.
"""
import argparse
import json
import random
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REGIONS = ["V1", "V4", "IT"]


def warmup_example_ids():
    """Neuron ids in the EXAMPLES block of game.js (the warm-up neurons)."""
    src = (ROOT / "game.js").read_text(encoding="utf-8")
    block = re.search(r"const EXAMPLES = \{(.*?)\n  \};", src, re.S)
    return set(re.findall(r'"((?:V1|V4|IT)_\w+)"', block.group(1))) if block else set()


def response_path(n):
    """Original .npy path for a neuron in neurons.json."""
    if n["region"] == "V4":
        return Path("gamedata/V4Responses") / f"responses_{n['session']}_neuron{n['num']}.npy"
    return Path(f"gamedata/{n['region']}responses/tuning_curve_responses/responses_neuron{n['num']}.npy")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, help="folder to write gamedata/ into")
    ap.add_argument("--per-region", type=int, default=20)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--spread", type=int, default=25,
                    help="extra images per neuron, evenly spaced by response (default 25)")
    ap.add_argument("--all-images", action="store_true",
                    help="copy every image of each chosen neuron (large)")
    args = ap.parse_args()

    out = Path(args.out).resolve()
    if out == ROOT:
        raise SystemExit("--out must not be the project root (it would overwrite the real gamedata/)")
    dest_root = out / "gamedata"
    if dest_root.exists():
        shutil.rmtree(dest_root)

    neurons = json.loads((ROOT / "neurons.json").read_text())
    examples = warmup_example_ids()
    rng = random.Random(args.seed)
    chosen = []
    for region in REGIONS:
        pool = [n for n in neurons if n["region"] == region]
        must = [n for n in pool if n["id"] in examples]
        rest = [n for n in pool if n["id"] not in examples]
        chosen += must + rng.sample(rest, max(0, min(len(rest), args.per_region - len(must))))

    n_images = 0
    for n in chosen:
        resp = response_path(n)
        (out / resp).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / resp, out / resp)
        img_dir = out / n["dir"]
        img_dir.mkdir(parents=True, exist_ok=True)
        all_files = sorted(p.name for p in (ROOT / n["dir"]).glob("*.jpg"))  # weakest -> strongest
        if args.all_images:
            files = set(all_files)
        else:
            k = min(args.spread, len(all_files))
            step = (len(all_files) - 1) / max(k - 1, 1)
            files = set(n["top"]) | set(n["bottom"]) | {all_files[round(i * step)] for i in range(k)}
        for f in sorted(files):
            shutil.copy2(ROOT / n["dir"] / f, img_dir / f)
            n_images += 1

    size = sum(p.stat().st_size for p in dest_root.rglob("*") if p.is_file())
    counts = {r: sum(n["region"] == r for n in chosen) for r in REGIONS}
    print(f"{dest_root}: {len(chosen)} neurons {counts}, {n_images} images, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
