"""Compare every key, array element and missing value to the publication snapshot."""
import hashlib
import json
import math
from pathlib import Path

NAME = 'have-movies-gotten-worse'


def compare(actual, expected, path="chart"):
    if isinstance(expected, dict) and isinstance(actual, dict) and actual.keys() == expected.keys():
        for k in expected:
            compare(actual[k], expected[k], path + "." + k)
    elif isinstance(expected, list) and isinstance(actual, list) and len(actual) == len(expected):
        for i, (a, b) in enumerate(zip(actual, expected)):
            compare(a, b, f"{path}[{i}]")
    elif type(expected) is float and type(actual) in (int, float):
        if not math.isclose(actual, expected, abs_tol=1e-10, rel_tol=0):
            raise ValueError(f"{path}: got {actual}, expected {expected}")
    elif type(actual) != type(expected) or actual != expected:
        raise ValueError(f"Mismatch at {path}")


def assets():
    pairs = [(f"assets/jsons/{NAME}.json", Path(f"results/{NAME}.json"))]
    for file in sorted(Path("figures").glob("*.png")):
        pairs.append((f"assets/images/{NAME}/{file.name}", file))
    for file in ("chart-data.js", NAME + ".js", NAME + ".css"):
        pairs.append((f"assets/{file.split('.')[-1]}/{file}", Path("viewer") / file))
    if len(pairs) != 8:
        raise ValueError("Expected four figures")
    return {"version": 2, "pages": {f"/{NAME}/": [
        dict(site=s, package=str(p), sha256=hashlib.sha256(p.read_bytes()).hexdigest())
        for s, p in pairs]}}


if __name__ == "__main__":
    compare(assets(), json.loads(Path("results/published.json").read_text()), "assets")
    data = json.loads(Path(f"work/{NAME}.json").read_text())
    compare(data, json.loads(Path(f"results/{NAME}.json").read_text()))
    print("All chart data and published file hashes agree.")
