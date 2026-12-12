"""Python side of the parity tests: forecast.py must reproduce the expected
output stored in tests/fixtures/*.json (the TypeScript server is tested
against the same files in server/test/)."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "plugin" / "skills" / "surf-guide" / "scripts"))
import forecast as fc  # noqa: E402

FIX = sorted((ROOT / "tests" / "fixtures").glob("*.json"))


class FixtureParity(unittest.TestCase):
    def test_fixtures_exist(self):
        self.assertGreaterEqual(len(FIX), 4)

    def test_expected_output(self):
        for path in FIX:
            with self.subTest(fixture=path.name):
                case = json.loads(path.read_text())
                results = [fc.analyze(s, m, w, case["hours"]) for s, m, w in
                           zip(case["spots"], case["marine"], case["weather"])]
                got = json.loads(json.dumps(fc.to_json(results, True),
                                            default=str))
                got.pop("fetched_at")
                self.assertEqual(got, case["expected"])


if __name__ == "__main__":
    unittest.main()
