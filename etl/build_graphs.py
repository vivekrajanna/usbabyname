"""Build 3-Lens Connected Name Clouds, Name Profiles, State Hotspots & Macro Trends from SSA data."""

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from etl.parse_ssa import parse_ssa_directory
from etl.phonetics import phonetic_key, sound_similarity, soundex, suffix_family

# Curated pop-culture & origin tags to enrich the Constellation Lens (automatically extended by trajectory correlation!)
CURATED_CONSTELLATIONS: Dict[str, Tuple[str, str]] = {
    "Ashley": ("90s Pop & Sitcom Wave", "Surged in the late 1980s–1990s after soap operas and pop culture; famously crossed from male to female."),
    "Ashlee": ("90s Pop & Sitcom Wave", "Spelling variant riding the massive 1990s Ashley phonetic cluster."),
    "Ashleigh": ("90s Pop & Sitcom Wave", "British-influenced -leigh spelling variant surging alongside Ashley in 1990."),
    "Brittany": ("90s Pop & Sitcom Wave", "Exploded in the late 1980s and peaked at #3 in 1990 — an iconic Millennial marker."),
    "Brianna": ("90s Pop & Sitcom Wave", "Celtic-rooted phonetic cousin of Brittany that surged through the 1990s."),
    "Brandy": ("90s Pop & Sitcom Wave", "Boosted by 1970s–90s pop & R&B music culture."),
    "Brooke": ("Nature & Celestial", "English nature name ('small stream') popularized in the 1980s–90s."),
    "Kristen": ("90s Pop & Sitcom Wave", "Scandinavian form of Christine peaking across the 1980s–90s."),
    "Kristin": ("90s Pop & Sitcom Wave", "Close phonetic twin of Kristen popular in the 1980s–90s."),
    "Kristina": ("90s Pop & Sitcom Wave", "International variant of Christina surging in 1990."),
    "Christine": ("Royal & Vintage Classics", "Classic Latin/Greek heritage name with deep multi-century roots."),
    "Jessica": ("90s Pop & Sitcom Wave", "Shakespearean coinage that dominated US #1 girl charts from 1985 through 1995."),
    "Jennifer": ("Pop-Culture Shockwaves", "Cornish form of Guinevere that held US #1 for 15 straight years (1970–1984)."),
    "Ariel": ("Pop-Culture Shockwaves", "Spiked sharply right after Disney's *The Little Mermaid* premiered in late 1989."),
    "Bella": ("Pop-Culture Shockwaves", "Rocketed up the charts after *Twilight* (2008–2012)."),
    "Arya": ("Pop-Culture Shockwaves", "Overnight shockwave propelled by *Game of Thrones* (2011–2019)."),
    "Elsa": ("Pop-Culture Shockwaves", "Experienced a dramatic 2014 jump following Disney's *Frozen*."),
    "Jordan": ("Gender-Crossover Pioneers", "Biblical river name supercharged by Michael Jordan and embraced equally for boys & girls."),
    "Taylor": ("Gender-Crossover Pioneers", "English occupational surname that crossed smoothly into a 1990s–2000s unisex favorite."),
    "Morgan": ("Gender-Crossover Pioneers", "Welsh 'sea-born' name bridging male and female charts across the 1990s."),
    "Casey": ("Gender-Crossover Pioneers", "Irish 'vigilant' name staying remarkably close to 50/50 gender balance."),
    "Jamie": ("Gender-Crossover Pioneers", "Scottish diminutive of James that balanced across both genders from the 1970s–90s."),
    "Riley": ("Gender-Crossover Pioneers", "Irish surname that crossed from boys to girls in the 2000s."),
    "Avery": ("Gender-Crossover Pioneers", "Old English 'ruler of the elves' — a classic 2000s gender-crossover bridge."),
    "Cameron": ("Gender-Crossover Pioneers", "Scottish clan name bridging boys and girls in the 1990s–2000s."),
    "Devon": ("Gender-Crossover Pioneers", "English county name popular across both boys and girls in 1990."),
    "Alexis": ("Gender-Crossover Pioneers", "Greek 'helper/defender' that flipped sharply female in the 1990s."),
    "Michael": ("Biblical Pillars", "Hebrew classic holding the #1 US boys rank for nearly half a century (1954–1998)."),
    "Micheal": ("Biblical Pillars", "Phonetic spelling variant closely orbiting Michael."),
    "Mitchell": ("Biblical Pillars", "English surname derived from Michael, peaking in the 1990s."),
    "Matthew": ("Biblical Pillars", "Timeless Hebrew classic consistently in the US Top 5 throughout the 1980s–90s."),
    "Christopher": ("Royal & Vintage Classics", "Greek 'bearer of Christ', a towering #2–#3 US boys staple of 1990."),
    "Joshua": ("Biblical Pillars", "Biblical Hebrew name peaking in the Top 5 from 1985 to 2005."),
    "Evelyn": ("100-Year Boomerangs", "1910s vintage classic that returned to the US Top 10 a century later."),
    "Theodore": ("100-Year Boomerangs", "Early-1900s presidential classic roaring back into the 2020s Top 10."),
    "Olivia": ("Royal & Vintage Classics", "Shakespearean classic that climbed steadily from 1990 to #1 in the 2020s."),
    "Liam": ("100-Year Boomerangs", "Irish short form of William that climbed from rare in 1990 to #1 nationwide."),
    "Gary": ("Mid-Century Time Capsules", "1950s Hollywood icon (Gary Cooper) that peaked sharply mid-century."),
    "Linda": ("Mid-Century Time Capsules", "1947 song-driven shockwave that ruled the late 1940s–50s."),
    "Aiden": ("Modern Sound Waves", "Irish 'little fire' that launched the massive 2000s–2010s -aiden rhyme wave."),
    "Jayden": ("Modern Sound Waves", "Modern phonetic coinage soaring alongside Aiden, Brayden, and Hayden."),
    "Brayden": ("Modern Sound Waves", "2000s -ayden cluster wave favorite."),
    "Hayden": ("Gender-Crossover Pioneers", "Old English name linking the -ayden phonetic cluster and unisex bridge."),
}

CONSTELLATION_COLORS: Dict[str, str] = {
    "90s Pop & Sitcom Wave": "#f472b6",
    "Pop-Culture Shockwaves": "#fb923c",
    "Gender-Crossover Pioneers": "#a78bfa",
    "Biblical Pillars": "#38bdf8",
    "Royal & Vintage Classics": "#fde047",
    "100-Year Boomerangs": "#34d399",
    "Modern Sound Waves": "#22d3ee",
    "Nature & Celestial": "#4ade80",
    "Mid-Century Time Capsules": "#94a3b8",
    "Regional Trendsetters": "#facc15",
}


def pearson_corr(vec_a: List[float], vec_b: List[float]) -> float:
    n = len(vec_a)
    if n < 3:
        return 0.0
    ma = sum(vec_a) / n
    mb = sum(vec_b) / n
    num = sum((a - ma) * (b - mb) for a, b in zip(vec_a, vec_b))
    da = math.sqrt(sum((a - ma) ** 2 for a in vec_a))
    db = math.sqrt(sum((b - mb) ** 2 for b in vec_b))
    if da == 0 or db == 0:
        return 0.0
    return num / (da * db)


def classify_sex_profile(female_pct: float) -> str:
    if female_pct >= 85.0:
        return "F"
    if female_pct <= 15.0:
        return "M"
    return "Unisex"


def compute_all_analytics(
    parsed: Dict[str, Any],
    min_lifetime_births: int = 50,
    top_nodes_per_graph: int = 65,
    focus_years: Optional[List[int]] = None,
) -> Dict[str, Any]:
    """Compute macro stats, name profiles, state hotspots, and 3-Lens Connected Clouds."""
    years: List[int] = parsed["years"]
    yearly_counts = parsed["yearly_counts"]
    state_totals = parsed["state_totals"]
    state_by_year = parsed["state_by_year"]

    # 1. Yearly Macro, Per-Year Ranks & Popular Male/Female Rankings (All Time + Every Single Year)
    yearly_macro: List[Dict[str, Any]] = []
    name_year_rank: Dict[str, Dict[int, int]] = defaultdict(dict)
    name_yearly: Dict[str, Dict[int, Dict[str, int]]] = defaultdict(dict)
    all_time_m: Dict[str, int] = defaultdict(int)
    all_time_f: Dict[str, int] = defaultdict(int)
    popular_by_year: Dict[str, Dict[str, List[Dict[str, Any]]]] = {}

    for yr in years:
        by_name = yearly_counts[yr]
        totals_list = sorted(
            ((nm, c["M"] + c["F"], c["M"], c["F"]) for nm, c in by_name.items()),
            key=lambda x: x[1],
            reverse=True,
        )
        total_births = sum(x[1] for x in totals_list) or 1
        top10_sum = sum(x[1] for x in totals_list[:10])
        boys = sorted(((nm, c["M"]) for nm, c in by_name.items() if c["M"] > 0), key=lambda x: x[1], reverse=True)
        girls = sorted(((nm, c["F"]) for nm, c in by_name.items() if c["F"] > 0), key=lambda x: x[1], reverse=True)

        for nm, cnt in boys:
            all_time_m[nm] += cnt
        for nm, cnt in girls:
            all_time_f[nm] += cnt

        popular_by_year[str(yr)] = {
            "M": [{"rank": i + 1, "name": nm, "count": cnt} for i, (nm, cnt) in enumerate(boys[:50])],
            "F": [{"rank": i + 1, "name": nm, "count": cnt} for i, (nm, cnt) in enumerate(girls[:50])],
        }

        boys_total = sum(cnt for _, cnt in boys)
        girls_total = sum(cnt for _, cnt in girls)
        male_pct = round((boys_total / float(total_births)) * 100.0, 2)
        female_pct = round((girls_total / float(total_births)) * 100.0, 2)

        yearly_macro.append(
            {
                "year": yr,
                "total_births": total_births,
                "boys_births": boys_total,
                "girls_births": girls_total,
                "male_pct": male_pct,
                "female_pct": female_pct,
                "unique_names": len(totals_list),
                "top10_share_pct": round((top10_sum / float(total_births)) * 100.0, 2),
                "top_boy": boys[0][0] if boys else "",
                "top_girl": girls[0][0] if girls else "",
            }
        )
        for rank, (nm, tot, m_cnt, f_cnt) in enumerate(totals_list, 1):
            name_year_rank[nm][yr] = rank
            name_yearly[nm][yr] = {"M": m_cnt, "F": f_cnt, "T": tot}

    popular_all_time = {
        "M": [
            {"rank": i + 1, "name": nm, "count": cnt}
            for i, (nm, cnt) in enumerate(sorted(all_time_m.items(), key=lambda kv: kv[1], reverse=True)[:100])
        ],
        "F": [
            {"rank": i + 1, "name": nm, "count": cnt}
            for i, (nm, cnt) in enumerate(sorted(all_time_f.items(), key=lambda kv: kv[1], reverse=True)[:100])
        ],
    }
    popular_rankings = {
        "all_time": popular_all_time,
        "by_year": popular_by_year,
    }

    # 2. Build Name Profiles
    name_profiles: Dict[str, Dict[str, Any]] = {}
    for nm, yr_map in name_yearly.items():
        tot_m = sum(v["M"] for v in yr_map.values())
        tot_f = sum(v["F"] for v in yr_map.values())
        tot = tot_m + tot_f
        if tot < min_lifetime_births:
            continue

        sorted_yrs = sorted(yr_map.keys())
        peak_yr = max(sorted_yrs, key=lambda y: yr_map[y]["T"])
        peak_cnt = yr_map[peak_yr]["T"]
        peak_rank = name_year_rank[nm].get(peak_yr, 999)
        female_pct = round((tot_f / float(tot)) * 100.0, 1)

        # Crossover year (first year where majority flipped between M and F)
        crossover_year: Optional[int] = None
        prev_dom: Optional[str] = None
        for y in sorted_yrs:
            c = yr_map[y]
            if c["T"] < 20:
                continue
            dom = "F" if c["F"] >= c["M"] else "M"
            if prev_dom and dom != prev_dom:
                crossover_year = y
                break
            prev_dom = dom

        # Shockwave velocity score: max relative jump between consecutive recorded years
        shockwave = 0.0
        for i in range(1, len(sorted_yrs)):
            prev_c = max(10, yr_map[sorted_yrs[i - 1]]["T"])
            curr_c = yr_map[sorted_yrs[i]]["T"]
            if curr_c >= 50:
                ratio = (curr_c - prev_c) / float(prev_c)
                if ratio > shockwave:
                    shockwave = ratio

        # Comeback (Boomerang) score: strong early presence + mid dip + strong late rebound
        comeback = 0.0
        if len(sorted_yrs) >= 3:
            early = max((yr_map[y]["T"] for y in sorted_yrs if y <= 1970), default=0)
            mid = min((yr_map[y]["T"] for y in sorted_yrs if 1975 <= y <= 2005), default=0)
            late = max((yr_map[y]["T"] for y in sorted_yrs if y >= 2010), default=0)
            if early > 0 and late > 0 and mid < min(early, late):
                comeback = round((min(early, late) / float(max(10, mid))), 2)

        # Constellation assignment
        curated = CURATED_CONSTELLATIONS.get(nm)
        if curated:
            constellation, origin_note = curated
        else:
            sex_prof = classify_sex_profile(female_pct)
            if sex_prof == "Unisex" or crossover_year:
                constellation = "Gender-Crossover Pioneers"
                origin_note = f"Balanced or crossover name peaking in {peak_yr}."
            elif comeback >= 2.0:
                constellation = "100-Year Boomerangs"
                origin_note = f"Generational comeback name returning strongly after an earlier era."
            elif shockwave >= 2.5:
                constellation = "Pop-Culture Shockwaves"
                origin_note = f"Rapid surge name peaking in {peak_yr}."
            elif 1985 <= peak_yr <= 1998:
                constellation = "90s Pop & Sitcom Wave"
                origin_note = f"Signature 1990s favorite peaking in {peak_yr}."
            elif peak_yr >= 2005:
                constellation = "Modern Sound Waves"
                origin_note = f"21st-century favorite peaking in {peak_yr}."
            else:
                constellation = "Royal & Vintage Classics"
                origin_note = f"Classic American name with peak popularity in {peak_yr}."

        # State distribution
        st_map = dict(sorted(state_totals.get(nm, {}).items(), key=lambda kv: kv[1], reverse=True))
        top_states = [{"state": st, "count": cnt} for st, cnt in list(st_map.items())[:8]]

        name_profiles[nm] = {
            "name": nm,
            "name_lower": nm.lower(),
            "phonetic_key": phonetic_key(nm),
            "soundex": soundex(nm),
            "suffix_family": suffix_family(nm),
            "sex_profile": classify_sex_profile(female_pct),
            "female_pct": female_pct,
            "total_births": tot,
            "peak_year": peak_yr,
            "peak_count": peak_cnt,
            "peak_rank": peak_rank,
            "crossover_year": crossover_year,
            "shockwave_score": round(shockwave, 2),
            "comeback_score": comeback,
            "constellation": constellation,
            "origin_note": origin_note,
            "yearly": [{"year": y, "M": yr_map[y]["M"], "F": yr_map[y]["F"], "T": yr_map[y]["T"], "rank": name_year_rank[nm][y]} for y in sorted_yrs],
            "states": st_map,
            "top_states": top_states,
        }

    # 3. Build 3-Lens Connected Name Clouds for selected years
    if focus_years:
        target_years = [y for y in focus_years if y in yearly_counts]
    else:
        # Include 1990 + every decade year + latest year (or all years if <= 18 years in dataset)
        if len(years) <= 18:
            target_years = list(years)
        else:
            picked = {years[0], years[-1]}
            for y in years:
                if y % 10 == 0 or y in (1989, 1990, 2008, 2014):
                    picked.add(y)
            target_years = sorted(picked)

    graph_snapshots: Dict[str, Dict[str, Any]] = {}

    for yr in target_years:
        by_name = yearly_counts[yr]
        ranked_names = sorted(
            (
                (nm, c["M"] + c["F"], c["M"], c["F"])
                for nm, c in by_name.items()
                if nm in name_profiles and (c["M"] + c["F"]) > 0
            ),
            key=lambda x: x[1],
            reverse=True,
        )
        top_slice = ranked_names[:top_nodes_per_graph]
        selected_names = [x[0] for x in top_slice]

        # Ensure prominent unisex bridge names for this year are included in gender_bridge lens
        unisex_extras = [
            x for x in ranked_names[top_nodes_per_graph:]
            if 12.0 <= (x[3] / float(x[1])) * 100.0 <= 88.0
        ][:12]

        def make_node(nm: str, tot: int, m_cnt: int, f_cnt: int, rank: int, lens: str) -> Dict[str, Any]:
            prof = name_profiles[nm]
            yr_fem_pct = round((f_cnt / float(tot)) * 100.0, 1) if tot else prof["female_pct"]
            yr_sex = classify_sex_profile(yr_fem_pct)
            yr_states = state_by_year.get(yr, {}).get(nm) or prof["states"]
            top_st = max(yr_states.items(), key=lambda kv: kv[1])[0] if yr_states else ""
            group = prof["phonetic_key"] if lens == "sound_alike" else (yr_sex if lens == "gender_bridge" else prof["constellation"])
            return {
                "id": nm,
                "count": tot,
                "M": m_cnt,
                "F": f_cnt,
                "rank": rank,
                "female_pct": yr_fem_pct,
                "sex_profile": yr_sex,
                "phonetic_key": prof["phonetic_key"],
                "constellation": prof["constellation"],
                "constellation_color": CONSTELLATION_COLORS.get(prof["constellation"], "#38bdf8"),
                "top_state": top_st,
                "group": group,
                "crossover_year": prof["crossover_year"],
            }

        # --- LENS 1: Sound-Alike Cluster Map (Phonetic Connections) ---
        sa_nodes = [make_node(nm, tot, m, f, idx + 1, "sound_alike") for idx, (nm, tot, m, f) in enumerate(top_slice)]
        sa_edges: List[Dict[str, Any]] = []
        for i in range(len(sa_nodes)):
            best_for_i: List[Tuple[float, int, str]] = []
            for j in range(i + 1, len(sa_nodes)):
                sim, reason = sound_similarity(sa_nodes[i]["id"], sa_nodes[j]["id"])
                if sim >= 0.62:
                    best_for_i.append((sim, j, reason))
            best_for_i.sort(reverse=True)
            for sim, j, reason in best_for_i[:4]:
                sa_edges.append(
                    {
                        "source": sa_nodes[i]["id"],
                        "target": sa_nodes[j]["id"],
                        "weight": sim,
                        "label": reason,
                        "kind": "phonetic",
                    }
                )
        graph_snapshots[f"sound_alike_{yr}"] = {
            "lens": "sound_alike",
            "year": yr,
            "title": f"{yr} Sound-Alike Cluster Map",
            "subtitle": "Names linked by shared phonetic roots, Metaphone skeletons & rhythmic endings.",
            "nodes": sa_nodes,
            "edges": sa_edges,
        }

        # --- LENS 2: Gender-Crossover Bridge (Unisex Nodes) ---
        gb_source = top_slice + unisex_extras
        gb_nodes = [make_node(nm, tot, m, f, idx + 1, "gender_bridge") for idx, (nm, tot, m, f) in enumerate(gb_source)]
        gb_edges: List[Dict[str, Any]] = []
        unisex_nodes = [n for n in gb_nodes if n["sex_profile"] == "Unisex" or n["crossover_year"]]
        male_nodes = [n for n in gb_nodes if n["sex_profile"] == "M"]
        female_nodes = [n for n in gb_nodes if n["sex_profile"] == "F"]

        # Link Unisex bridge nodes to each other AND to their closest phonetic/rank neighbors on M & F poles!
        for i in range(len(unisex_nodes)):
            u = unisex_nodes[i]
            for j in range(i + 1, len(unisex_nodes)):
                u2 = unisex_nodes[j]
                if abs(u["female_pct"] - u2["female_pct"]) <= 22.0:
                    gb_edges.append({
                        "source": u["id"], "target": u2["id"], "weight": 0.78,
                        "label": f"Unisex bridge peers ({u['female_pct']:.0f}% / {u2['female_pct']:.0f}% F)", "kind": "bridge",
                    })
            # Connect to top 2 phonetic/nearby M nodes and F nodes so the bridge visibly spans both sides!
            m_cands = sorted(
                ((sound_similarity(u["id"], m["id"])[0] + (0.25 if u["top_state"] == m["top_state"] else 0.0), m) for m in male_nodes),
                key=lambda x: x[0], reverse=True,
            )[:2]
            f_cands = sorted(
                ((sound_similarity(u["id"], f["id"])[0] + (0.25 if u["top_state"] == f["top_state"] else 0.0), f) for f in female_nodes),
                key=lambda x: x[0], reverse=True,
            )[:2]
            for sc, m in m_cands:
                gb_edges.append({
                    "source": u["id"], "target": m["id"], "weight": round(max(0.45, sc), 2),
                    "label": f"Male-side bridge ({u['female_pct']:.0f}% F)", "kind": "bridge-m",
                })
            for sc, f in f_cands:
                gb_edges.append({
                    "source": u["id"], "target": f["id"], "weight": round(max(0.45, sc), 2),
                    "label": f"Female-side bridge ({u['female_pct']:.0f}% F)", "kind": "bridge-f",
                })

        graph_snapshots[f"gender_bridge_{yr}"] = {
            "lens": "gender_bridge",
            "year": yr,
            "title": f"{yr} Gender-Crossover Bridge",
            "subtitle": "Boys on the left, girls on the right, and unisex bridge names glowing in between.",
            "nodes": gb_nodes,
            "edges": gb_edges,
        }

        # --- LENS 3: Pop-Culture & Origin Constellation ---
        co_nodes = [make_node(nm, tot, m, f, idx + 1, "constellation") for idx, (nm, tot, m, f) in enumerate(top_slice)]
        co_edges: List[Dict[str, Any]] = []
        # Precompute aligned time-series vectors for trajectory correlation
        vecs: Dict[str, List[float]] = {}
        for n in co_nodes:
            ym = name_yearly[n["id"]]
            vecs[n["id"]] = [float(ym.get(y, {}).get("T", 0)) for y in years]

        for i in range(len(co_nodes)):
            ni = co_nodes[i]
            links_i: List[Tuple[float, int, str]] = []
            for j in range(i + 1, len(co_nodes)):
                nj = co_nodes[j]
                same_const = ni["constellation"] == nj["constellation"]
                corr = pearson_corr(vecs[ni["id"]], vecs[nj["id"]])
                if same_const and corr >= 0.35:
                    links_i.append((0.8 + 0.2 * corr, j, f"{ni['constellation']} (r={corr:.2f})"))
                elif same_const:
                    links_i.append((0.68, j, f"Same constellation: {ni['constellation']}"))
                elif corr >= 0.85:
                    links_i.append((corr, j, f"Co-rising era twins (r={corr:.2f})"))
            links_i.sort(reverse=True)
            for wt, j, label in links_i[:3]:
                co_edges.append({
                    "source": ni["id"], "target": co_nodes[j]["id"],
                    "weight": round(wt, 3), "label": label, "kind": "constellation",
                })

        graph_snapshots[f"constellation_{yr}"] = {
            "lens": "constellation",
            "year": yr,
            "title": f"{yr} Pop-Culture & Origin Constellation",
            "subtitle": "Names grouped by shared cultural waves, pop-culture surges & co-rising trajectories.",
            "nodes": co_nodes,
            "edges": co_edges,
        }

    # Compute Era Twins for featured names (top profiles + all graph & popular leaderboard names)
    featured_names = set()
    for snap in graph_snapshots.values():
        for n in snap["nodes"]:
            featured_names.add(n["id"])
    for sex in ("M", "F"):
        for row in popular_all_time[sex]:
            featured_names.add(row["name"])
        for yr_bucket in popular_by_year.values():
            for row in yr_bucket[sex][:25]:
                featured_names.add(row["name"])
    for nm in sorted(name_profiles.keys(), key=lambda n: name_profiles[n]["total_births"], reverse=True)[:500]:
        featured_names.add(nm)

    top_twin_pool = sorted(
        (nm for nm in featured_names if nm in name_profiles),
        key=lambda n: name_profiles[n]["total_births"],
        reverse=True,
    )[:300]
    prof_vecs = {nm: [float(name_yearly[nm].get(y, {}).get("T", 0)) for y in years] for nm in top_twin_pool}
    for nm in top_twin_pool:
        twins = sorted(
            ((pearson_corr(prof_vecs[nm], prof_vecs[other]), other) for other in top_twin_pool if other != nm),
            reverse=True,
        )[:4]
        name_profiles[nm]["era_twins"] = [{"name": o, "corr": round(c, 2)} for c, o in twins if c >= 0.5]

    # Compact web_profiles keeps every featured name (all graph nodes + popular M/F leaderboards + top 500)
    # so the web JSON stays fast (~2-4 MB even on 146 years / 2.1M rows!) while processed/ stores all profiles.
    web_profiles = {nm: name_profiles[nm] for nm in featured_names if nm in name_profiles}

    return {
        "meta": {
            "years": years,
            "default_year": 1990 if 1990 in target_years else target_years[-1],
            "available_graph_years": target_years,
            "has_state_data": parsed["has_state"],
            "total_profiles": len(name_profiles),
            "web_profiles_count": len(web_profiles),
            "files_parsed": parsed["files_parsed"],
            "rows_parsed": parsed["rows_parsed"],
        },
        "yearly_macro": yearly_macro,
        "popular_rankings": popular_rankings,
        "name_profiles": web_profiles,
        "all_name_profiles_count": len(name_profiles),
        "graph_snapshots": graph_snapshots,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Build USBabyNames 3-Lens Connected Clouds & Appwrite JSON bundles.")
    parser.add_argument("--input", default="", help="Input folder containing SSA yob*.txt / State *.TXT files")
    parser.add_argument("--out", default=str(ROOT / "web" / "public" / "data"), help="Output directory for web JSON snapshots")
    parser.add_argument("--processed", default=str(ROOT / "data" / "processed"), help="Output directory for Appwrite seeder JSON")
    parser.add_argument("--min-births", type=int, default=50, help="Minimum lifetime births to include a name profile")
    parser.add_argument("--top-nodes", type=int, default=65, help="Max nodes per Connected Cloud snapshot")
    args = parser.parse_args(argv)

    raw_dir = Path(args.input) if args.input else (ROOT / "data" / "raw")
    sample_dir = ROOT / "data" / "sample"
    raw_files = [p for p in raw_dir.rglob("*") if p.is_file() and p.suffix.lower() in (".txt", ".csv") and not p.name.lower().startswith("readme")] if raw_dir.is_dir() else []
    source_dir = raw_dir if raw_files else sample_dir

    print(f"[USBabyNames ETL] Reading SSA text data from: {source_dir}", flush=True)
    parsed = parse_ssa_directory(source_dir)
    if not parsed["years"]:
        print(f"No valid SSA rows found in {source_dir}. See data/README.md.", file=sys.stderr)
        return 1

    bundle = compute_all_analytics(
        parsed,
        min_lifetime_births=args.min_births,
        top_nodes_per_graph=args.top_nodes,
    )

    for out_dir in (Path(args.out), Path(args.processed)):
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "atlas_bundle.json").write_text(
            json.dumps(bundle, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        (out_dir / "meta.json").write_text(json.dumps(bundle["meta"], indent=2), encoding="utf-8")

    m = bundle["meta"]
    print(
        f"[USBabyNames ETL] Done! Parsed {m['rows_parsed']} rows across {m['files_parsed']} file(s) "
        f"({m['years'][0]}–{m['years'][-1]}). Generated {m['total_profiles']} name profiles and "
        f"{len(bundle['graph_snapshots'])} 3-lens Connected Cloud snapshots -> {args.out}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
