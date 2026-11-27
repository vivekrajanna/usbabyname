"""Unit tests for phonetic Sound-Alike engine and 3-Lens Connected Cloud graph builder."""

import unittest
from pathlib import Path

from etl.build_graphs import compute_all_analytics
from etl.parse_ssa import parse_ssa_directory
from etl.phonetics import phonetic_key, sound_similarity, soundex

ROOT = Path(__file__).resolve().parent.parent


class PhoneticsAndGraphsTests(unittest.TestCase):
    def test_sound_alike_pairs_score_high(self) -> None:
        sim_ash, _ = sound_similarity("Ashley", "Ashleigh")
        sim_kri, _ = sound_similarity("Kristen", "Kristin")
        sim_mic, _ = sound_similarity("Michael", "Micheal")
        sim_diff, _ = sound_similarity("Ashley", "Theodore")

        self.assertGreaterEqual(sim_ash, 0.85)
        self.assertGreaterEqual(sim_kri, 0.85)
        self.assertGreaterEqual(sim_mic, 0.85)
        self.assertLess(sim_diff, 0.4)
        self.assertEqual(soundex("Ashley"), soundex("Ashlee"))
        self.assertEqual(phonetic_key("Ashley"), phonetic_key("Ashleigh"))

    def test_three_lenses_built_for_1990(self) -> None:
        parsed = parse_ssa_directory(ROOT / "data" / "sample")
        bundle = compute_all_analytics(parsed)
        snaps = bundle["graph_snapshots"]

        for lens in ("sound_alike", "gender_bridge", "constellation"):
            key = f"{lens}_1990"
            self.assertIn(key, snaps)
            self.assertGreater(len(snaps[key]["nodes"]), 20)
            self.assertGreater(len(snaps[key]["edges"]), 10)

        # Verify Gender-Crossover Bridge includes Jordan & Casey as Unisex nodes
        gb_nodes = {n["id"]: n for n in snaps["gender_bridge_1990"]["nodes"]}
        self.assertEqual(gb_nodes["Jordan"]["sex_profile"], "Unisex")
        self.assertEqual(gb_nodes["Casey"]["sex_profile"], "Unisex")

        # Verify Ashley's profile captures its male->female crossover and state hotspots
        ashley = bundle["name_profiles"]["Ashley"]
        self.assertIsNotNone(ashley["crossover_year"])
        self.assertGreater(len(ashley["top_states"]), 0)

        # Verify popular rankings for Male & Female (All Time + per-year)
        pop = bundle["popular_rankings"]
        self.assertGreater(len(pop["all_time"]["M"]), 5)
        self.assertGreater(len(pop["all_time"]["F"]), 5)
        self.assertEqual(pop["all_time"]["M"][0]["name"], "Michael")
        self.assertIn("1990", pop["by_year"])
        self.assertGreater(len(pop["by_year"]["1990"]["F"]), 5)

        # Verify yearly_macro includes boys/girls counts and M/F percentages
        m1990 = next(r for r in bundle["yearly_macro"] if r["year"] == 1990)
        self.assertGreater(m1990["boys_births"], 0)
        self.assertGreater(m1990["girls_births"], 0)
        self.assertAlmostEqual(m1990["male_pct"] + m1990["female_pct"], 100.0, delta=0.2)


if __name__ == "__main__":
    unittest.main()
