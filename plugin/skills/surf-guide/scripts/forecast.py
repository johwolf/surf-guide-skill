#!/usr/bin/env python3
"""
Pulls swell, wind, weather and tides from Open-Meteo for one or several surf
spots and prints a compact table (or JSON).

Several spots cost ONE pair of HTTP requests, so five candidates are two calls,
not ten. Standard library only, no API key.

Requires network access to api.open-meteo.com and marine-api.open-meteo.com.
On 403 or another network restriction, see references/guide.md.

Several spots (preferred):
  python scripts/forecast.py --compact --days 2 \\
      --spot "El Cotillo:28.68,-14.01,270" \\
      --spot "Corralejo:28.74,-13.83,45"

Single spot:
  python scripts/forecast.py --lat 28.68 --lon -14.01 --name "El Cotillo" \\
      --facing 270

Machine-readable (same analysis, for tools and servers):
  python scripts/forecast.py --json --compact --spot "..."

Spot format is  Name:lat,lon[,facing]  where facing is the direction the beach
looks out to sea in degrees (0=N, 90=E, 180=S, 270=W). Facing is what lets the
script call the wind offshore or onshore, which is the single biggest factor in
the rating. Without it, only light or glassy wind counts as a good window.
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from itertools import groupby

MARINE = "https://marine-api.open-meteo.com/v1/marine"
WEATHER = "https://api.open-meteo.com/v1/forecast"

MARINE_VARS = ",".join([
    "wave_height", "wave_period", "wave_direction",
    "swell_wave_height", "swell_wave_period", "swell_wave_direction",
    "secondary_swell_wave_height", "secondary_swell_wave_period",
    "secondary_swell_wave_direction",
    "wind_wave_height", "wind_wave_period", "wind_wave_direction",
    "sea_surface_temperature", "sea_level_height_msl",
])
WEATHER_VARS = ("wind_speed_10m,wind_direction_10m,wind_gusts_10m,"
                "temperature_2m,precipitation,cloud_cover")

MAX_DAYS = 7          # marine models thin out beyond ~7 days
GLASSY_KN = 5         # below this, direction hardly matters
LIGHT_KN = 8          # "good" threshold when the facing is unknown
TIDE_MIN_SWING = 0.05  # m; smaller wiggles are model noise, not tide turns
TIDE_TINY_RANGE = 0.3  # m; below this the tide barely matters for surfing
RETRY_STATUS = {429, 500, 502, 503, 504}

# Lower is better. Glassy beats every direction.
WIND_RANK = {"glassy": 0, "offshore": 0, "cross-off": 1,
             "cross-on": 2, "onshore": 3}


# --------------------------------------------------------------------------
# Fetching
# --------------------------------------------------------------------------

class FetchError(RuntimeError):
    pass


def get(url, params, attempts=3):
    """GET with retry on rate limits and server errors. Returns a list with one
    entry per requested location (Open-Meteo returns a bare object for one)."""
    full = f"{url}?{urllib.parse.urlencode(params)}"
    last = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(full, timeout=30) as r:
                data = json.load(r)
            return data if isinstance(data, list) else [data]
        except urllib.error.HTTPError as e:
            last = e
            if e.code not in RETRY_STATUS or attempt == attempts - 1:
                break
            wait = e.headers.get("Retry-After") if e.headers else None
            try:
                delay = min(float(wait), 20.0) if wait else 2.0 * 2 ** attempt
            except ValueError:
                delay = 2.0 * 2 ** attempt
            time.sleep(delay)
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            last = e
            if attempt == attempts - 1:
                break
            time.sleep(2.0 * 2 ** attempt)
    raise FetchError(f"{url}: {last}")


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------

def compass(deg):
    if deg is None:
        return "?"
    pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE",
           "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
    return pts[int((deg % 360) / 22.5 + 0.5) % 16]


def wind_state(wind_from_deg, facing_deg, speed_kn=None):
    """Wind is given as the direction it comes FROM. Offshore means it blows
    off the land, i.e. from the opposite of the beach's facing.
    Example: beach faces W (270), wind from E (90) -> offshore."""
    if speed_kn is not None and speed_kn < GLASSY_KN:
        return "glassy"
    if facing_deg is None or wind_from_deg is None:
        return "?"
    diff = abs((wind_from_deg - (facing_deg + 180) + 180) % 360 - 180)
    if diff <= 45:
        return "offshore"
    if diff <= 90:
        return "cross-off"
    if diff <= 135:
        return "cross-on"
    return "onshore"


def parse_spot(s):
    """'Name:lat,lon[,facing]' -> dict"""
    if ":" not in s:
        sys.exit(f"Bad --spot value {s!r}. Expected Name:lat,lon[,facing]")
    name, coords = s.rsplit(":", 1)
    parts = [p.strip() for p in coords.split(",")]
    if len(parts) not in (2, 3):
        sys.exit(f"Bad coordinates in {s!r}. Expected lat,lon[,facing]")
    try:
        spot = {"name": name.strip(), "lat": float(parts[0]),
                "lon": float(parts[1]),
                "facing": float(parts[2]) % 360 if len(parts) == 3 else None}
    except ValueError:
        sys.exit(f"Non-numeric coordinates in {s!r}")
    if not (-90 <= spot["lat"] <= 90 and -180 <= spot["lon"] <= 180):
        sys.exit(f"Coordinates out of range in {s!r} (lat first, then lon)")
    return spot


def _at(series, i):
    try:
        return series[i]
    except (IndexError, TypeError):
        return None


def _t(s):
    return datetime.strptime(s, "%Y-%m-%dT%H:%M")


def _r(x, nd=1):
    return None if x is None else round(x, nd)


# --------------------------------------------------------------------------
# Tides
# --------------------------------------------------------------------------

def tide_extremes(times, heights):
    """High and low water from an hourly sea-level series.

    Finds local extremes and refines time and height with a parabola through
    the three surrounding points, so the result isn't locked to the full hour.
    Same-type neighbours keep the more extreme one; swings smaller than
    TIDE_MIN_SWING are dropped as noise."""
    pts = [(t, h) for t, h in zip(times, heights) if h is not None]
    found = []
    for i in range(1, len(pts) - 1):
        (_, a), (t, b), (_, c) = pts[i - 1], pts[i], pts[i + 1]
        if b >= a and b > c:
            kind = "high"
        elif b <= a and b < c:
            kind = "low"
        else:
            continue
        denom = a - 2 * b + c
        off = 0.0 if denom == 0 else max(-0.5, min(0.5, 0.5 * (a - c) / denom))
        height = b - 0.25 * (a - c) * off
        when = _t(t) + timedelta(hours=off)
        found.append({"type": kind, "time": when, "height": height})

    kept = []
    for e in found:
        if kept and kept[-1]["type"] == e["type"]:
            better = (e["height"] > kept[-1]["height"] if e["type"] == "high"
                      else e["height"] < kept[-1]["height"])
            if better:
                kept[-1] = e
        elif kept and abs(e["height"] - kept[-1]["height"]) < TIDE_MIN_SWING:
            continue
        else:
            kept.append(e)
    return kept


def tide_at(times, heights, i):
    """Height and trend (rising/falling) at index i."""
    h = _at(heights, i)
    if h is None:
        return None, None
    nxt = _at(heights, i + 1)
    prv = _at(heights, i - 1)
    if nxt is not None:
        trend = "rising" if nxt > h else "falling"
    elif prv is not None:
        trend = "rising" if h > prv else "falling"
    else:
        trend = None
    return h, trend


# --------------------------------------------------------------------------
# Analysis
# --------------------------------------------------------------------------

def build_rows(spot, m, w, hours):
    """Join marine and weather hourly data by timestamp (not by index) and
    keep the requested daylight hours."""
    mh, wh = m.get("hourly", {}) or {}, w.get("hourly", {}) or {}
    widx = {t: i for i, t in enumerate(wh.get("time", []))}
    sea = mh.get("sea_level_height_msl") or []
    rows = []
    for i, t in enumerate(mh.get("time", [])):
        if not (hours[0] <= int(t[11:13]) <= hours[1]):
            continue
        j = widx.get(t)
        if j is None:
            continue
        g = lambda k: _at(mh.get(k), i)          # noqa: E731
        v = lambda k: _at(wh.get(k), j)          # noqa: E731
        height = g("wave_height")
        if height is None:
            height = g("swell_wave_height")
        ws = v("wind_speed_10m")
        if height is None or ws is None:
            continue
        tide_h, tide_trend = tide_at(mh.get("time", []), sea, i)
        rows.append({
            "time": t,
            "wave_h": height, "wave_p": g("wave_period"),
            "swell": {"h": g("swell_wave_height"), "p": g("swell_wave_period"),
                      "d": g("swell_wave_direction")},
            "swell2": {"h": g("secondary_swell_wave_height"),
                       "p": g("secondary_swell_wave_period"),
                       "d": g("secondary_swell_wave_direction")},
            "windsea": {"h": g("wind_wave_height"), "p": g("wind_wave_period"),
                        "d": g("wind_wave_direction")},
            "wind_kn": ws, "gust_kn": v("wind_gusts_10m"),
            "wind_dir": v("wind_direction_10m"),
            "wind_state": wind_state(v("wind_direction_10m"), spot["facing"],
                                     ws),
            "air_c": v("temperature_2m"), "rain_mm": v("precipitation") or 0.0,
            "tide_m": tide_h, "tide_trend": tide_trend,
        })
    return rows


def _runs(rows):
    """Split rows into runs of consecutive hours."""
    runs, cur = [], []
    for r in rows:
        if cur and _t(r["time"]) - _t(cur[-1]["time"]) != timedelta(hours=1):
            runs.append(cur)
            cur = []
        cur.append(r)
    if cur:
        runs.append(cur)
    return runs


def windows(day_rows, facing):
    """Best wind windows of a day, as contiguous runs only.

    Takes the best wind class that occurs (glassy/offshore, then cross-off,
    then cross-on, then everything) and returns up to two runs of that class,
    longest and calmest first."""
    if facing is None:
        tiers = [lambda r: r["wind_kn"] < LIGHT_KN]
    else:
        tiers = [lambda r: WIND_RANK.get(r["wind_state"], 9) <= 1,
                 lambda r: WIND_RANK.get(r["wind_state"], 9) <= 2]
    tiers.append(lambda r: True)

    for ok in tiers:
        good = [r for r in day_rows if ok(r)]
        if good:
            break
    runs = _runs(good)
    runs.sort(key=lambda run: (-len(run),
                               sum(r["wind_kn"] for r in run) / len(run)))
    out = []
    for run in runs[:2]:
        if out and len(run) < 2:
            continue  # a lone second hour is noise, not a window
        winds = [r["wind_kn"] for r in run]
        states = []
        for r in run:
            if r["wind_state"] not in states:
                states.append(r["wind_state"])
        tides = [r["tide_m"] for r in run if r["tide_m"] is not None]
        out.append({
            "start": run[0]["time"][11:16],
            "end": run[-1]["time"][11:16],
            "hours": len(run),
            "wind_kn": [_r(min(winds), 0), _r(max(winds), 0)],
            "wind_states": states,
            "wave_m": _r(max(r["wave_h"] for r in run)),
            "tide_m": ([_r(tides[0], 2), _r(tides[-1], 2)] if tides else None),
        })
    return out


def summarize_day(date, rows, facing, tides_all, sea_by_day):
    peak = max(rows, key=lambda r: r["wave_h"])
    winds = [r["wind_kn"] for r in rows]
    airs = [r["air_c"] for r in rows if r["air_c"] is not None]
    rain = sum(r["rain_mm"] for r in rows)
    lo = min(rows, key=lambda r: r["wind_kn"])
    hi = max(rows, key=lambda r: r["wind_kn"])
    day_tides = [e for e in tides_all if e["time"].strftime("%Y-%m-%d") == date]
    levels = sea_by_day.get(date, [])
    tide_range = (max(levels) - min(levels)) if len(levels) > 1 else None

    def comp(c):
        return None if c["h"] is None or c["h"] < 0.1 else {
            "height_m": _r(c["h"]), "period_s": _r(c["p"], 0),
            "dir": compass(c["d"])}

    return {
        "date": date,
        "waves_max_m": _r(peak["wave_h"]),
        "at_peak": {"swell": comp(peak["swell"]),
                    "secondary_swell": comp(peak["swell2"]),
                    "wind_sea": comp(peak["windsea"])},
        "wind_kn": [_r(min(winds), 0), _r(max(winds), 0)],
        "wind_dir": [compass(lo["wind_dir"]), compass(hi["wind_dir"])],
        "air_c": [_r(min(airs), 0), _r(max(airs), 0)] if airs else None,
        "rain_mm": _r(rain),
        "windows": windows(rows, facing),
        "tides": [{"type": e["type"], "time": e["time"].strftime("%H:%M"),
                   "height_m": _r(e["height"], 2)} for e in day_tides],
        "tide_range_m": _r(tide_range, 2),
    }


def analyze(spot, m, w, hours):
    mh = m.get("hourly", {}) or {}
    times = mh.get("time", [])
    sea = mh.get("sea_level_height_msl") or []
    sst = [x for x in (mh.get("sea_surface_temperature") or []) if x is not None]
    result = {
        "name": spot["name"], "lat": spot["lat"], "lon": spot["lon"],
        "facing": spot["facing"],
        "facing_compass": compass(spot["facing"]) if spot["facing"] is not None
        else None,
        "water_c": _r(sum(sst) / len(sst)) if sst else None,
        "has_tide_data": any(h is not None for h in sea),
        "days": [], "rows": [], "error": None,
    }
    if not times:
        result["error"] = ("no wave data returned; coordinates may sit inland "
                           "or in a sheltered harbour, move them into open water")
        return result

    rows = build_rows(spot, m, w, hours)
    if not rows:
        result["error"] = "no data in the requested hour range"
        return result

    tides_all = tide_extremes(times, sea)
    sea_by_day = {}
    for t, h in zip(times, sea):
        if h is not None:
            sea_by_day.setdefault(t[:10], []).append(h)

    for date, day_rows in groupby(rows, key=lambda r: r["time"][:10]):
        result["days"].append(summarize_day(date, list(day_rows),
                                            spot["facing"], tides_all,
                                            sea_by_day))
    result["rows"] = rows
    return result


# --------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------

def _comp_txt(c):
    if not c:
        return None
    return f"{c['height_m']:.1f}m {c['period_s']:.0f}s {c['dir']}"


def _span(lo, hi, fmt, unit):
    return (f"{lo:{fmt}}{unit}" if lo == hi
            else f"{lo:{fmt}}–{hi:{fmt}}{unit}")


def _tide_txt(day):
    if not day["tides"]:
        return None
    parts = [f"{'HW' if e['type'] == 'high' else 'LW'} {e['time']} "
             f"{e['height_m']:+.1f}m" for e in day["tides"]]
    rng = day["tide_range_m"]
    note = ""
    if rng is not None and rng < TIDE_TINY_RANGE:
        note = "  (range tiny, tide barely matters)"
    return "tide " + ", ".join(parts) + note


def render_text(res, compact):
    print(f"# {res['name']}  ({res['lat']}, {res['lon']})")
    head = []
    if res["water_c"] is not None:
        head.append(f"Water: {res['water_c']:.1f}C")
    head.append(f"Faces: {res['facing_compass']} ({res['facing']:.0f}°)"
                if res["facing"] is not None
                else "No facing given (wind state unknown, light wind = good)")
    if not res["has_tide_data"] and not res["error"]:
        head.append("no tide data for this point")
    print("# " + "  ".join(head))
    if res["error"]:
        print(f"# {res['error']}\n")
        return

    if compact:
        for d in res["days"]:
            ap = d["at_peak"]
            mix = [x for x in (_comp_txt(ap["swell"]),
                               _comp_txt(ap["secondary_swell"])) if x]
            ws = ap["wind_sea"]
            if ws and ws["height_m"] >= 0.3:
                mix.append(f"windsea {ws['height_m']:.1f}m")
            line = (f"  {d['date']}  waves {d['waves_max_m']:.1f}m"
                    f" ({' + '.join(mix) or 'no breakdown'})"
                    f"  wind {_span(*d['wind_kn'], '.0f', 'kn')}"
                    f" {d['wind_dir'][0]}→{d['wind_dir'][1]}")
            if d["air_c"]:
                line += f"  air {d['air_c'][0]:.0f}–{d['air_c'][1]:.0f}C"
            if d["rain_mm"] and d["rain_mm"] > 0.5:
                line += f"  rain {d['rain_mm']:.0f}mm"
            print(line)
            for n, win in enumerate(d["windows"]):
                label = "best window" if n == 0 else "also"
                span = (f"{win['start']}–{win['end']}" if win["hours"] > 1
                        else win["start"])
                tide = ""
                if win["tide_m"]:
                    a, b = win["tide_m"]
                    tide = (f", tide {a:+.1f}m" if round(a, 1) == round(b, 1)
                            else f", tide {a:+.1f}→{b:+.1f}m")
                print(f"    {label}: {span} ({'/'.join(win['wind_states'])}, "
                      f"{_span(*win['wind_kn'], '.0f', 'kn')}, "
                      f"waves ≤{win['wave_m']:.1f}m{tide})")
            tide_line = _tide_txt(d)
            if tide_line:
                print(f"    {tide_line}")
    else:
        print(f"\n{'Time':<17}{'Waves':<8}{'Swell':<16}{'Wind':<28}"
              f"{'Tide':<10}{'Air':<6}{'Rain'}")
        for r in res["rows"]:
            sw = r["swell"]
            swell = (f"{sw['h']:.1f}m {sw['p']:.0f}s {compass(sw['d'])}"
                     if sw["h"] is not None else "-")
            gust = f"({r['gust_kn']:.0f})" if r["gust_kn"] is not None else ""
            wind = (f"{r['wind_kn']:.0f}kn{gust} {compass(r['wind_dir'])} "
                    f"{r['wind_state']}")
            tide = (f"{r['tide_m']:+.1f}{'↑' if r['tide_trend'] == 'rising' else '↓'}"
                    if r["tide_m"] is not None else "-")
            air = f"{r['air_c']:.0f}C" if r["air_c"] is not None else "-"
            print(f"{r['time'].replace('T', ' '):<17}{r['wave_h']:.1f}m{'':<4}"
                  f"{swell:<16}{wind:<28}{tide:<10}{air:<6}"
                  f"{r['rain_mm']:.1f}mm")
        for d in res["days"]:
            tide_line = _tide_txt(d)
            if tide_line:
                print(f"  {d['date']} {tide_line}")
    print()


def to_json(results, compact):
    out = []
    for res in results:
        item = {k: v for k, v in res.items() if k != "rows"}
        if not compact:
            item["hourly"] = res["rows"]
        out.append(item)
    return {
        "units": {"wave": "m", "wind": "kn", "temp": "C", "tide": "m (MSL)"},
        "source": "Open-Meteo (CC BY 4.0)",
        "fetched_at": datetime.now().astimezone().isoformat(timespec="minutes"),
        "notes": ["open-water model values, not face height on the peak",
                  "tide times from model sea level; they tend to run early (about 15-45 min depending on coast), cross-check when the call hinges on the tide; not for navigation"],
        "spots": out,
    }


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------

def fetch(spots, days):
    base = {"latitude": ",".join(str(s["lat"]) for s in spots),
            "longitude": ",".join(str(s["lon"]) for s in spots),
            "timezone": "auto", "forecast_days": days}
    marine = get(MARINE, {**base, "hourly": MARINE_VARS})
    weather = get(WEATHER, {**base, "hourly": WEATHER_VARS,
                            "wind_speed_unit": "kn"})
    if len(marine) != len(spots) or len(weather) != len(spots):
        raise FetchError(f"asked for {len(spots)} spots, got {len(marine)} wave "
                         f"and {len(weather)} weather results; re-run the spots "
                         f"individually")
    return marine, weather


def main(argv=None):
    p = argparse.ArgumentParser(
        description="Surf forecast (swell, wind, tides) from Open-Meteo.")
    p.add_argument("--spot", action="append", default=[],
                   help="Name:lat,lon[,facing] - repeat for several spots")
    p.add_argument("--lat", type=float)
    p.add_argument("--lon", type=float)
    p.add_argument("--name", default="Spot")
    p.add_argument("--facing", type=float, default=None,
                   help="direction the beach faces out to sea, in degrees")
    p.add_argument("--days", type=int, default=3,
                   help=f"forecast days, 1-{MAX_DAYS} (default 3)")
    p.add_argument("--hours", type=int, nargs=2, default=[6, 20],
                   metavar=("FROM", "TO"),
                   help="daylight hours used for rows and windows")
    p.add_argument("--compact", action="store_true",
                   help="daily summary with best windows and tides instead of "
                        "hourly rows (preferred, far fewer tokens)")
    p.add_argument("--json", action="store_true",
                   help="print JSON instead of text")
    a = p.parse_args(argv)

    spots = [parse_spot(s) for s in a.spot]
    if a.lat is not None and a.lon is not None:
        spots.append({"name": a.name, "lat": a.lat, "lon": a.lon,
                      "facing": None if a.facing is None else a.facing % 360})
    if not spots:
        sys.exit("Give at least one --spot or a --lat/--lon pair.")
    days = max(1, min(a.days, MAX_DAYS))
    if days != a.days:
        print(f"# --days clamped to {days}", file=sys.stderr)

    try:
        marine, weather = fetch(spots, days)
    except FetchError as e:
        print(f"ERROR fetching forecast: {e}", file=sys.stderr)
        print("On 403 / host not in allowlist: network access is not enabled. "
              "On 429: rate limited, wait a minute or switch to the fallback "
              "sources in references/guide.md.", file=sys.stderr)
        return 2

    results = [analyze(s, m, w, a.hours)
               for s, m, w in zip(spots, marine, weather)]

    if a.json:
        json.dump(to_json(results, a.compact), sys.stdout, ensure_ascii=False,
                  indent=1, default=str)
        print()
        return 0

    print("# Wind in knots (1 kn = 1.85 km/h). Tide in m relative to mean "
          "sea level.\n")
    for res in results:
        render_text(res, a.compact)
    print("# Source: Open-Meteo (CC BY 4.0). Open-water model values, not face "
          "height on the peak. Tide times are model estimates that tend to run early "
          "(about 15-45 min depending on coast); not for navigation.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
