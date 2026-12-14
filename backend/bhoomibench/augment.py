"""Optional Pillow raster augmentation; transformed boxes remain case-bound.

Input JSON rows require path (PNG/JPEG), fields[].bbox_pixels and split. SVG
cards must be rasterized first using a renderer with an installed Kannada font.
No claim is made that those optional dependencies ran in this delivery.
"""
import argparse
import io
import json
import math
import random
from pathlib import Path


def rotate_box(box,angle,width,height):
    c,s=math.cos(math.radians(angle)),math.sin(math.radians(angle)); cx,cy=width/2,height/2
    x0,y0,x1,y1=box
    points=[(cx+c*(x-cx)+s*(y-cy),cy-s*(x-cx)+c*(y-cy)) for x,y in [(x0,y0),(x1,y0),(x1,y1),(x0,y1)]]
    raw=[min(x for x,y in points),min(y for x,y in points),max(x for x,y in points),max(y for x,y in points)]
    clipped=[max(0,min(width,raw[0])),max(0,min(height,raw[1])),max(0,min(width,raw[2])),max(0,min(height,raw[3]))]
    return clipped, clipped!=raw


def augment(manifest,out,seed=42):
    from PIL import Image,ImageEnhance,ImageFilter
    from bhoomibench.validate import read_rows
    from bhoomibench.generate import write_jsonl
    source=Path(manifest).parent; out=Path(out);out.mkdir(parents=True,exist_ok=True);rng=random.Random(seed);rows=[]
    for row in read_rows(manifest):
        path=(source/row['path']).resolve()
        if source.resolve() not in path.parents: raise ValueError('Unsafe image path')
        with Image.open(path) as original:
            original.load(); img=original.convert('RGB')
        angle=rng.uniform(-9,9); blur=rng.uniform(0,2);contrast=rng.uniform(.4,1.2);brightness=rng.uniform(.5,1.1);quality=rng.randint(35,90)
        img=img.rotate(angle,expand=False,fillcolor='white').filter(ImageFilter.GaussianBlur(blur))
        img=ImageEnhance.Contrast(img).enhance(contrast);img=ImageEnhance.Brightness(img).enhance(brightness)
        name=row['document_id']+'-aug.jpg';img.save(out/name,quality=quality)
        fields=[]
        for field in row['fields']:
            box,truncated=rotate_box(field['bbox_pixels'],angle,*img.size)
            fields.append({**field,'bbox_pixels':box,'truncated':truncated})
        rows.append({**row,'source_path':row['path'],'path':name,'fields':fields,'augmentation':
                     {'seed':seed,'rotation':angle,'gaussian_blur':blur,'contrast':contrast,'brightness':brightness,'jpeg_quality':quality}})
    write_jsonl(out/'augmentations.jsonl',rows);return len(rows)


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('manifest');p.add_argument('out');p.add_argument('--seed',type=int,default=42)
    a=p.parse_args();print(augment(**vars(a)))
