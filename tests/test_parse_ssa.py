"""Unit tests for National + State SSA file parser."""

import tempfile
import unittest
from pathlib import Path

from etl.parse_ssa import parse_ssa_directory

ROOT = Path(__file__).resolve().parent.parent


class ParseSSATests(unittest.TestCase):
    def test_parses_sample_state_dataset(self) -> None:
        parsed = parse_ssa_directory(ROOT / "data" / "sample")
        self.assertTrue(parsed["has_state"])
        self.assertIn(1990, parsed["years"])
        self.assertGreater(parsed["rows_parsed"], 1000)
        self.assertIn("Ashley", parsed["state_totals"])
        self.assertIn("CA", parsed["state_totals"]["Ashley"])

    def test_parses_both_national_and_state_formats(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "yob1990.txt").write_text("Ashley,F,45554\nJordan,M,16125\nJordan,F,6423\n", encoding="utf-8")
            (d / "CA.TXT").write_text("CA,F,1990,Ashley,6200\nCA,M,1990,Jordan,2100\n", encoding="utf-8")
            parsed = parse_ssa_directory(d)
            self.assertTrue(parsed["has_national"])
            self.assertTrue(parsed["has_state"])
            self.assertEqual(parsed["yearly_counts"][1990]["Ashley"]["F"], 45554)
            self.assertEqual(parsed["state_totals"]["Ashley"]["CA"], 6200)


if __name__ == "__main__":
    unittest.main()
