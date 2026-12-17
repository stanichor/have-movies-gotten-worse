"""Rebuild all chart values from two local MovieLens releases."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

from matching import link, release_year
from smooth import fit_loess, grouped, REPETITIONS, SPAN

YEARS = np.arange(1930, 2001)
AGES = {1: ("Under 18", "#0072b2"), 18: ("18–24", "#008568"), 25: ("25–34", "#a16b00"),
        35: ("35–44", "#d55e00"), 45: ("45–49", "#b24678"), 50: ("50–55", "#7856a6"),
        56: ("56+", "#4d4d4d")}
OUTPUT = Path("work")


def check_inputs(root):
    for name, digest in json.loads(Path("inputs.json").read_text()).items():
        sha = hashlib.sha256()
        with (root / name).open("rb") as f:
            for block in iter(lambda: f.read(2**20), b""):
                sha.update(block)
        if sha.hexdigest() != digest:
            raise ValueError(f"Unexpected input {name}. Check release and line endings.")


def read_dat(path):
    with path.open(encoding="latin1") as f:
        for line in f:
            yield line.rstrip("\n").split("::")


def yearly(points):
    values = defaultdict(list)
    for year, rating in points:
        values[year].append(rating)
    return dict(counts=[len(values[y]) for y in YEARS], mean=[float(np.mean(values[y])) for y in YEARS])


def first_three(folder):
    titles = {int(i): title for i, title, _ in read_dat(folder / "movies.dat")}
    users = {int(i): int(age) for i, _, age, _, _ in read_dat(folder / "users.dat")}
    years = {i: release_year(t) for i, t in titles.items()}
    counts = Counter(years.values())
    hist = [counts[y] for y in YEARS]
    sums, sizes = defaultdict(int), Counter()
    for u, i, r, _ in read_dat(folder / "ratings.dat"):
        mid = int(i)
        if 1930 <= years[mid] <= 2000:
            for age in (0, users[int(u)]):
                sums[age, mid] += int(r)
                sizes[age, mid] += 1
    points = defaultdict(list)
    for (age, mid), total in sorted(sums.items(), key=lambda pair: (years[pair[0][1]], pair[0][1])):
        points[age].append((years[mid], total / sizes[age, mid]))
    print("Fitting overall curve", flush=True)
    fit = dict(zip(("grid", "mean", "lower", "upper"), fit_loess(sorted(points[0]))))
    groups = []
    for age, (label, color) in AGES.items():
        curves, coverage = grouped(points[age], YEARS, 20261101 + age, relative=True)
        groups.append(dict(id=str(age), label=label, color=color, movies=len(points[age]),
                           years=YEARS.tolist(), coverage=coverage, **curves))
    return titles, dict(
        startYear=1930, endYear=2000, ageGroups=groups,
        histogram=dict(years=YEARS.tolist(), counts=hist, total=sum(hist), includesUnrated=True),
        methods=dict(span=SPAN, bootstrapResamples=REPETITIONS, weighting="Equal movie weights",
                     display="More than 30 movies in the centered five-year window"),
        presentation=dict(author="Stanichor", source="GroupLens MovieLens 1M",
                          earlyMean=sum(hist[:20])/20, recentShare=sum(hist[-11:])/sum(hist)),
        annual=yearly(points[0]), fit={k: v.tolist() for k, v in fit.items()})


def comparison(folder, old):
    print("Reading MovieLens 25M and fitting both catalogs", flush=True)
    movies = pd.read_csv(folder / "movies.csv")
    titles = dict(zip(movies.movieId, movies.title))
    selected = link(old, titles, OUTPUT / "crosswalk.csv")
    sums = np.zeros(max(titles)+1)
    sizes = np.zeros(len(sums), dtype=np.int64)
    for batch in pd.read_csv(folder / "ratings.csv", usecols=["movieId", "rating"], chunksize=1000000):
        sizes += np.bincount(batch.movieId, minlength=len(sums))
        sums += np.bincount(batch.movieId, weights=batch.rating, minlength=len(sums))
    if sizes.sum() != 25000095:
        raise ValueError("Incomplete ratings")
    points = {"full": [], "subset": []}
    for i, title in titles.items():
        y = release_year(title)
        if y is not None and 1930 <= y <= 2000 and sizes[i]:
            point = (y, sums[i] / sizes[i])
            points["full"].append(point)
            if i in selected:
                points["subset"].append(point)
    result, annual = {}, {}
    for group, seed in [("full", 20261102), ("subset", 20261106)]:
        curves, _ = grouped(sorted(points[group]), YEARS, seed)
        annual[group] = yearly(points[group])
        result[group] = dict(**curves, counts=annual[group]["counts"])
    gap = np.subtract(annual["subset"]["mean"], annual["full"]["mean"])
    print("1930–59 equal-year gap", gap[:30].mean())
    np.testing.assert_allclose(gap[:30].mean(), .41113733467564934, rtol=0, atol=1e-10)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("data"))
    args = parser.parse_args()
    check_inputs(args.data)
    OUTPUT.mkdir(exist_ok=True)
    old, result = first_three(args.data / "ml-1m")
    result["catalog"] = comparison(args.data / "ml-25m", old)
    (OUTPUT / "have-movies-gotten-worse.json").write_text(json.dumps(result, allow_nan=False))
