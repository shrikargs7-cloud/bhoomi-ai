"""Reproducible synthetic records. Never calls the rule engine for ground truth.

python -m bhoomibench.generate --cases 1000 --gis 2000 --pairs 10000 --out datasets/full
SVG pages are text-labelled test cards, not government certificate replicas.
"""
import argparse
import hashlib
import json
import random
from pathlib import Path
from xml.sax.saxutils import escape

VERSION = "bhoomibench-0.1"
TYPES = ["RTC", "MUTATION_EXTRACT", "ENCUMBRANCE", "SALE_DEED", "PARTITION_DEED",
         "DEATH_CERTIFICATE", "SURVEY_SKETCH", "FAMILY_TREE", "MORTGAGE_DEED", "DISCHARGE_DEED"]
GOALS = ["SELL", "INHERIT", "LOAN", "VERIFY_PURCHASE", "SUBDIVIDE"]
RULES = ["R"+str(n) for n in range(1,16)] + ["R12G"]
NOTICE = "SYNTHETIC TRAINING CARD - NOT VALID FOR OFFICIAL USE"
HEADINGS = {
    "train": ["Land record specimen", "Recorded details", "Fictional register"],
    "validation": ["Document exercise", "Teaching record", "Example fields"],
    "test": ["Held-out layout", "Independent test card", "Fictional evidence page"],
}


def write_json(path, value):
    Path(path).write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True)+"\n")


def write_jsonl(path, rows):
    Path(path).write_text("".join(json.dumps(r, ensure_ascii=False, sort_keys=True)+"\n" for r in rows))


def split_for(index, count):
    return "train" if index < int(count*.70) else "validation" if index < int(count*.85) else "test"


def generate(out, cases=100, gis=200, pairs=1000, seed=42):
    if cases < 20 or gis < 0 or pairs < 20:
        raise ValueError("Use at least 20 cases and pairs for meaningful split checks")
    out = Path(out); out.mkdir(parents=True, exist_ok=True)
    pages = out/"pages"; pages.mkdir(exist_ok=True)
    rng = random.Random(seed)
    indices = list(range(cases)); rng.shuffle(indices)
    cases_rows, documents, entity_pairs, geometries = [], [], [], []
    for rank, i in enumerate(indices):
        cid = f"SYN-{seed}-{i:06d}"
        split = split_for(rank, cases)
        mode = ["clean", "single", "multiple", "ambiguous", "insufficient", "corrupted"][i % 6]
        rule = RULES[(i//6) % len(RULES)]
        # Labels describe intended scenarios, not measured detection outcomes.
        expected = [rule] if mode == "single" else [rule, RULES[(RULES.index(rule)+1)%len(RULES)]] if mode == "multiple" else []
        case = {"case_id": cid, "split": split, "seed": seed, "synthetic": True,
                "mode": mode, "scenario_rule_ids": expected,
                "ground_truth_scope": "scenario intent; only R2 and R8 executable fixtures validated separately",
                "expected_assessability": "not_assessable" if mode in ("insufficient", "corrupted") else "scenario_specific",
                "goal": GOALS[i % 5], "owner_group": cid+"-family", "template_group": split,
                "documents": []}
        for j in range(6):
            kind = TYPES[(i+j) % len(TYPES)]
            did = cid+f"-D{j}"
            owner = f"Fictional Owner {seed}-{i}"
            field_values = [("survey_number", f"SYN-{i}/1"), ("recorded_owners", owner),
                            ("registration_number", f"SYN-{i}-{j}"), ("total_extent", 2.0),
                            ("record_date", "2020-01-01")]
            # Honest, executable R2 micro-corpus: differing RTC/deed extent.
            if rule == "R2" and mode in ("single", "multiple") and j in (0,1):
                kind = "RTC" if j == 0 else "SALE_DEED"
                field_values[-2] = ("total_extent" if j == 0 else "extent_allotted", 2.0 if j == 0 else 3.0)
            if rule == "R8" and mode in ("single", "multiple") and j == 0:
                kind = "MORTGAGE_DEED"
            language = "Kannada / English" if i % 2 else "English"
            title = f"{HEADINGS[split][j % 3]}: {kind.replace('_', ' ')}"
            lines = [NOTICE, title, "ಕಲ್ಪಿತ ತರಬೇತಿ ದಾಖಲೆ" if i % 2 else "Fictional training record"]
            lines += [f"{k}: {v}" for k,v in field_values]
            fields = [{"field_name": k, "value": v, "page": 1, "source_text": f"{k}: {v}",
                       "bbox_pixels": [40, 110+n*30, 760, 136+n*30]} for n,(k,v) in enumerate(field_values)]
            svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="white"/>'
            svg += ''.join(f'<text x="40" y="{40+n*30}" font-size="16">{escape(line)}</text>' for n,line in enumerate(lines))+'</svg>'
            (pages/(did+'.svg')).write_text(svg)
            doc = {"document_id": did, "case_id": cid, "split": split, "synthetic": True,
                   "document_type": kind, "language": language, "template_group": split,
                   "text": "\n".join(lines), "fields": fields, "page_size": [800,600],
                   "path": f"pages/{did}.svg", "sha256": hashlib.sha256(svg.encode()).hexdigest()}
            documents.append(doc); case["documents"].append(did)
        cases_rows.append(case)
    # Each pair's identity group is unique and never appears in another split.
    for i in range(pairs):
        split = split_for(i,pairs)
        same = bool(rng.getrandbits(1)); hard = i % 3 == 0
        name = f"Synthetic Person {seed}-{i}"
        entity_pairs.append({"pair_id": f"PAIR-{seed}-{i}", "case_id": f"PAIRGROUP-{seed}-{i}", "split": split,
            "a": {"name": name, "father": f"Parent {i}", "parcel": f"P-{i}", "reference": f"ID-SYN-{i}"},
            "b": {"name": name if hard else name.replace("Person", "P.") if same else f"Different Person {i}",
                  "father": f"Parent {i}" if same else f"Other Parent {i}",
                  "parcel": f"P-{i}" if same or hard else f"OtherP-{i}",
                  "reference": f"ID-SYN-{i}" if same else f"OtherID-SYN-{i}"},
            "same_person": same, "synthetic": True, "hard_negative": hard and not same})
    for i in range(gis):
        x,y = 77 + (i % 50)*.001, 12+(i//50)*.001
        def rect(x,y,w=.0005):
            return [[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]]
        scenario = ["separate", "adjacent", "overlap", "hole", "duplicate", "invalid"][i%6]
        first = {"type":"Polygon","coordinates":[rect(x,y)]}
        second = {"type":"Polygon","coordinates":[rect(x+.001 if scenario=="separate" else x+.0005 if scenario=="adjacent" else x+.00025,y)]}
        if scenario == "hole":
            first["coordinates"].append(rect(x+.0001,y+.0001,.0003))
            second["coordinates"] = [rect(x+.00015,y+.00015,.0001)]
        if scenario == "duplicate": second = first
        if scenario == "invalid": second = {"type":"Polygon","coordinates":[[["bad",y],[x,y],[x,y]]]}
        features = [{"type":"Feature","properties":{"parcel_id":f"SYN-{i}-"+("0" if scenario=="duplicate" else str(j))},"geometry":g} for j,g in enumerate((first,second))]
        geometries.append({"scenario_id":f"GIS-{seed}-{i}","split":split_for(i,max(gis,1)),"synthetic":True,
                           "scenario":scenario,"expect_material_overlap":scenario=="overlap",
                           "expect_assessable":scenario not in ("duplicate","invalid"),
                           "geojson":{"type":"FeatureCollection","features":features}})
    for name, rows in (("cases",cases_rows),("documents",documents),("entity_pairs",entity_pairs),("gis",geometries)):
        write_jsonl(out/(name+'.jsonl'),rows)
    manifest={"version":VERSION,"seed":seed,"synthetic":True,"license":"CC0-1.0 (generated fictional fixtures only)",
              "counts":{"cases":len(cases_rows),"documents":len(documents),"svg_pages":len(documents),"raster_images":0,"entity_pairs":len(entity_pairs),"gis":len(geometries)},
              "split_policy":"Case-level 70/15/15; pair groups isolated; separate heading templates per split",
              "limits":["No real land records", "Scenario tags are not complete 16-rule ground truth", "No handwritten Kannada or real OCR validation"]}
    manifest["file_sha256"] = {name: hashlib.sha256((out/name).read_bytes()).hexdigest() for name in ("cases.jsonl", "documents.jsonl", "entity_pairs.jsonl", "gis.jsonl")}
    write_json(out/'manifest.json',manifest)
    return manifest


def main():
    p=argparse.ArgumentParser(); p.add_argument('--out',required=True); p.add_argument('--cases',type=int,default=100)
    p.add_argument('--gis',type=int,default=200); p.add_argument('--pairs',type=int,default=1000); p.add_argument('--seed',type=int,default=42)
    args=p.parse_args(); print(json.dumps(generate(**vars(args)),indent=2))


if __name__=='__main__': main()
