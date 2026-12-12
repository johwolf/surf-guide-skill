#!/usr/bin/env python3
"""Builds tests/fixtures/*.json: raw Open-Meteo responses plus the expected
analysis from forecast.py. Both the Python script and the TypeScript server
are tested against these files, so any difference between them is a bug.

  python3 tools/make_fixtures.py            # refresh expected output only
  python3 tools/make_fixtures.py --fetch    # also re-download the raw data
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin" / "skills" / "surf-guide" / "scripts"))
import forecast as fc  # noqa: E402

FIX = ROOT / "tests" / "fixtures"

LIVE = {
    "biscay-canaries-3d": {"spots": [
        {"name": "Hossegor", "lat": 43.67, "lon": -1.45, "facing": 270},
        {"name": "El Cotillo", "lat": 28.68, "lon": -14.03, "facing": 270}],
        "days": 3, "hours": [6, 20]},
    "no-facing-2d": {"spots": [
        {"name": "Ericeira", "lat": 38.97, "lon": -9.43, "facing": None}],
        "days": 2, "hours": [0, 23]},
    "mediterranean-tiny-tide-1d": {"spots": [
        {"name": "Barceloneta", "lat": 41.37, "lon": 2.20, "facing": 135}],
        "days": 1, "hours": [6, 20]},
}


def expected(case):
    results = [fc.analyze(s, m, w, case["hours"]) for s, m, w in
               zip(case["spots"], case["marine"], case["weather"])]
    out = json.loads(json.dumps(fc.to_json(results, True), default=str))
    out.pop("fetched_at")
    return out


def synthetic_inland():
    """A point the marine model has no data for."""
    return {"spots": [{"name": "Inland", "lat": 48.0, "lon": 8.0,
                       "facing": None}], "days": 1, "hours": [6, 20],
            "marine": [{"hourly": {}}],
            "weather": [{"hourly": {"time": ["2026-12-14T06:00"],
                                    "wind_speed_10m": [5.0]}}]}


def main():
    fetch = "--fetch" in sys.argv
    FIX.mkdir(parents=True, exist_ok=True)
    for name, case in LIVE.items():
        path = FIX / f"{name}.json"
        if fetch or not path.exists():
            m, w = fc.fetch(case["spots"], case["days"])
            case = {**case, "marine": m, "weather": w}
        else:
            case = json.loads(path.read_text())
        case["expected"] = expected(case)
        path.write_text(json.dumps(case, indent=1) + "\n")
    case = synthetic_inland()
    case["expected"] = expected(case)
    (FIX / "synthetic-inland.json").write_text(json.dumps(case, indent=1) + "\n")
    print("\n".join(sorted(p.name for p in FIX.glob("*.json"))))


if __name__ == "__main__":
    main()
