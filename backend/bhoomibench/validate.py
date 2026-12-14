"""Validate hashes, family/case splits, bounding boxes and synthetic markings."""
import argparse
import hashlib
import json
from pathlib import Path
from bhoomibench.generate import NOTICE, write_json


def read_rows(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines() if line.strip()]


def validate(root):
    root=Path(root); errors=[]; cases=read_rows(root/'cases.jsonl'); documents=read_rows(root/'documents.jsonl')
    manifest=json.loads((root/"manifest.json").read_text())
    for name,expected in manifest.get("file_sha256",{}).items():
        if hashlib.sha256((root/name).read_bytes()).hexdigest()!=expected: errors.append("Manifest checksum mismatch: "+name)
    index={c['case_id']:c for c in cases}
    ids=set(); groups={}
    for case in cases:
        group=case['owner_group']; split=case['split']
        if group in groups and groups[group]!=split: errors.append('Family split leakage: '+group)
        groups[group]=split
    for doc in documents:
        if doc['document_id'] in ids: errors.append('Duplicate document ID')
        ids.add(doc['document_id'])
        if doc['case_id'] not in index or index[doc['case_id']]['split']!=doc['split']: errors.append('Case split leakage')
        if doc['template_group']!=doc['split']: errors.append('Template split leakage')
        path=(root/doc['path']).resolve()
        if root.resolve() not in path.parents: errors.append('Unsafe dataset path'); continue
        data=path.read_bytes()
        if hashlib.sha256(data).hexdigest()!=doc['sha256']: errors.append('Page hash mismatch')
        if NOTICE not in doc['text'] or not doc['synthetic']: errors.append('Synthetic label missing')
        w,h=doc['page_size']
        for f in doc['fields']:
            x0,y0,x1,y1=f['bbox_pixels']
            if not (0<=x0<x1<=w and 0<=y0<y1<=h): errors.append('Invalid field box')
    pair_groups={}
    for pair in read_rows(root/'entity_pairs.jsonl'):
        if pair['case_id'] in pair_groups and pair_groups[pair['case_id']]!=pair['split']: errors.append('Entity leakage')
        pair_groups[pair['case_id']]=pair['split']
    return {'valid':not errors,'errors':errors,'cases':len(cases),'documents':len(documents)}


if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('root'); a=p.parse_args(); result=validate(a.root)
    write_json(Path(a.root)/'validation.json',result); print(json.dumps(result,indent=2)); raise SystemExit(0 if result['valid'] else 1)
