"""Offline tests for plugin/skills/surf-guide/scripts/forecast.py. No network needed.

Run:  python -m unittest discover -s tests
"""

import io
import json
import math
import sys
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timedelta
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "plugin" / "skills" / "surf-guide" / "scripts"))
import forecast as fc  # noqa: E402

TIDE_PERIOD_H = 12.42
START = datetime(2026, 12, 13, 0, 0)


def _times(n):
    return [(START + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M")
            for i in range(n)]


def _tide(i, amp=1.5, phase=0.0):
    return amp * math.cos(2 * math.pi * (i - phase) / TIDE_PERIOD_H)


def fake_marine(n=48, amp=1.5, tide=True):
    t = _times(n)
    return {"hourly": {
        "time": t,
        "wave_height": [1.4] * n, "wave_period": [10] * n,
        "wave_direction": [290] * n,
        "swell_wave_height": [1.1] * n, "swell_wave_period": [12] * n,
        "swell_wave_direction": [295] * n,
        "secondary_swell_wave_height": [0.4] * n,
        "secondary_swell_wave_period": [7] * n,
        "secondary_swell_wave_direction": [0] * n,
        "wind_wave_height": [0.5] * n, "wind_wave_period": [5] * n,
        "wind_wave_direction": [20] * n,
        "sea_surface_temperature": [19.0] * n,
        "sea_level_height_msl": ([_tide(i, amp) for i in range(n)] if tide
                                 else [None] * n),
    }}


def fake_weather(n=48, wind_dir=None):
    """Facing 270: wind from 90 is offshore, from 270 onshore.
    Default day: offshore 06-08, onshore 09-17, offshore 18-20."""
    t = _times(n)
    if wind_dir is None:
        wind_dir = [90 if (h % 24) <= 8 or (h % 24) >= 18 else 270
                    for h in range(n)]
    return {"hourly": {
        "time": t,
        "wind_speed_10m": [10.0] * n, "wind_direction_10m": wind_dir,
        "wind_gusts_10m": [15.0] * n, "temperature_2m": [16 + (h % 24) / 4
                                                         for h in range(n)],
        "precipitation": [0.0] * n, "cloud_cover": [50] * n,
    }}


SPOT = {"name": "Test", "lat": 28.68, "lon": -14.01, "facing": 270.0}


class WindState(unittest.TestCase):
    def test_classes(self):
        self.assertEqual(fc.wind_state(90, 270, 10), "offshore")
        self.assertEqual(fc.wind_state(270, 270, 10), "onshore")
        self.assertEqual(fc.wind_state(0, 270, 10), "cross-off")
        self.assertEqual(fc.wind_state(225, 270, 10), "cross-on")

    def test_glassy_beats_direction(self):
        self.assertEqual(fc.wind_state(270, 270, 3), "glassy")

    def test_unknown_facing(self):
        self.assertEqual(fc.wind_state(90, None, 10), "?")


class ParseSpot(unittest.TestCase):
    def test_ok(self):
        s = fc.parse_spot("El Cotillo:28.68,-14.01,270")
        self.assertEqual((s["name"], s["lat"], s["lon"], s["facing"]),
                         ("El Cotillo", 28.68, -14.01, 270.0))

    def test_facing_wraps(self):
        self.assertEqual(fc.parse_spot("X:1,2,450")["facing"], 90.0)

    def test_out_of_range(self):
        with self.assertRaises(SystemExit):
            fc.parse_spot("X:-14.01,200")


class Windows(unittest.TestCase):
    def test_split_windows_not_merged(self):
        """The old version reported 06:00-20:00 here, across the onshore
        afternoon. The windows must be the two real offshore runs."""
        res = fc.analyze(SPOT, fake_marine(), fake_weather(), [6, 20])
        wins = res["days"][0]["windows"]
        spans = [(w["start"], w["end"]) for w in wins]
        self.assertIn(("06:00", "08:00"), spans)
        self.assertIn(("18:00", "20:00"), spans)
        for w in wins:
            self.assertEqual(w["wind_states"], ["offshore"])

    def test_wind_range_is_min_max(self):
        weather = fake_weather()
        weather["hourly"]["wind_speed_10m"] = [8, 8, 8, 8, 8, 8,  # 00-05
                                               12, 6, 9] + [10] * 39
        res = fc.analyze(SPOT, fake_marine(), weather, [6, 20])
        best = res["days"][0]["windows"][0]
        self.assertEqual((best["start"], best["end"]), ("06:00", "08:00"))
        self.assertEqual(best["wind_kn"], [6, 12])

    def test_air_is_min_max(self):
        res = fc.analyze(SPOT, fake_marine(), fake_weather(), [6, 20])
        self.assertEqual(res["days"][0]["air_c"], [18, 21])

    def test_no_facing_uses_light_wind(self):
        spot = dict(SPOT, facing=None)
        weather = fake_weather()
        weather["hourly"]["wind_speed_10m"] = [12.0] * 10 + [6.0] * 4 + \
            [12.0] * 34
        res = fc.analyze(spot, fake_marine(), weather, [6, 20])
        best = res["days"][0]["windows"][0]
        self.assertEqual((best["start"], best["end"]), ("10:00", "13:00"))

    def test_join_by_timestamp(self):
        """Weather series shifted by one hour must not misalign rows."""
        weather = fake_weather(49)
        weather["hourly"]["time"] = _times(49)[1:] + ["2026-12-15T01:00"]
        weather["hourly"]["wind_direction_10m"] = (
            weather["hourly"]["wind_direction_10m"][1:] + [90])
        res = fc.analyze(SPOT, fake_marine(), weather, [6, 20])
        row7 = next(r for r in res["rows"] if r["time"].endswith("07:00"))
        self.assertEqual(row7["wind_state"], "offshore")


class Tides(unittest.TestCase):
    def test_extremes_and_refined_times(self):
        m = fake_marine(48)["hourly"]
        ext = fc.tide_extremes(m["time"], m["sea_level_height_msl"])
        kinds = [e["type"] for e in ext]
        # alternating, no duplicates
        self.assertTrue(all(a != b for a, b in zip(kinds, kinds[1:])))
        lows = [e for e in ext if e["type"] == "low"]
        # first true low at 6.21 h -> refined time within 10 minutes
        expected = START + timedelta(hours=TIDE_PERIOD_H / 2)
        self.assertLess(abs((lows[0]["time"] - expected).total_seconds()), 600)
        self.assertAlmostEqual(lows[0]["height"], -1.5, delta=0.05)

    def test_noise_filtered(self):
        times = _times(10)
        heights = [0.0, 0.5, 1.0, 1.02, 1.01, 1.03, 0.6, 0.1, -0.3, -0.2]
        ext = fc.tide_extremes(times, heights)
        self.assertEqual([e["type"] for e in ext], ["high", "low"])

    def test_day_summary_and_tiny_range(self):
        res = fc.analyze(SPOT, fake_marine(amp=0.1), fake_weather(), [6, 20])
        d = res["days"][0]
        self.assertTrue(d["tides"])
        self.assertLess(d["tide_range_m"], fc.TIDE_TINY_RANGE)
        self.assertIn("range tiny", fc._tide_txt(d))

    def test_missing_tide_data(self):
        res = fc.analyze(SPOT, fake_marine(tide=False), fake_weather(),
                         [6, 20])
        self.assertFalse(res["has_tide_data"])
        self.assertEqual(res["days"][0]["tides"], [])

    def test_window_carries_tide(self):
        res = fc.analyze(SPOT, fake_marine(), fake_weather(), [6, 20])
        self.assertEqual(len(res["days"][0]["windows"][0]["tide_m"]), 2)


class EndToEnd(unittest.TestCase):
    def _run(self, *args, marine=None, weather=None):
        marine = marine or [fake_marine()]
        weather = weather or [fake_weather()]
        with mock.patch.object(fc, "get", side_effect=[marine, weather]):
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = fc.main(list(args))
        return code, buf.getvalue()

    def test_compact_text(self):
        code, out = self._run("--compact", "--spot", "T:28.68,-14.01,270")
        self.assertEqual(code, 0)
        self.assertIn("best window: 06:00–08:00", out)
        self.assertIn("HW", out)
        self.assertIn("LW", out)
        self.assertNotIn("06:00–20:00", out)

    def test_hourly_text(self):
        code, out = self._run("--spot", "T:28.68,-14.01,270")
        self.assertEqual(code, 0)
        self.assertIn("offshore", out)
        self.assertIn("↑", out + "↓")

    def test_json(self):
        code, out = self._run("--json", "--compact",
                              "--spot", "T:28.68,-14.01,270")
        self.assertEqual(code, 0)
        data = json.loads(out)
        spot = data["spots"][0]
        self.assertNotIn("hourly", spot)
        self.assertEqual(spot["days"][0]["at_peak"]["swell"]["dir"], "WNW")

    def test_count_mismatch_is_error(self):
        code, _ = self._run("--spot", "A:1,2", "--spot", "B:3,4",
                            marine=[fake_marine()],
                            weather=[fake_weather()])
        self.assertEqual(code, 2)

    def test_inland_point(self):
        code, out = self._run("--compact", "--spot", "T:48,8,270",
                              marine=[{"hourly": {}}])
        self.assertEqual(code, 0)
        self.assertIn("no wave data", out)


class Retry(unittest.TestCase):
    def test_retries_429_then_succeeds(self):
        import urllib.error
        err = urllib.error.HTTPError("u", 429, "Too Many", {"Retry-After": "0"},
                                     None)
        ok = mock.MagicMock()
        ok.__enter__.return_value = io.BytesIO(b'{"hourly": {}}')
        with mock.patch.object(fc.urllib.request, "urlopen",
                               side_effect=[err, ok]), \
                mock.patch.object(fc.time, "sleep"):
            self.assertEqual(fc.get("https://x", {}), [{"hourly": {}}])

    def test_gives_up_on_403(self):
        import urllib.error
        err = urllib.error.HTTPError("u", 403, "Forbidden", {}, None)
        with mock.patch.object(fc.urllib.request, "urlopen",
                               side_effect=[err]):
            with self.assertRaises(fc.FetchError):
                fc.get("https://x", {})


if __name__ == "__main__":
    unittest.main()
