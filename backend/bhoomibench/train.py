"""Train actual dependency-free baselines; checkpoints are safe JSON, not pickle.

Document model: multinomial Naive Bayes. Entity model: regularized logistic
regression on interpretable similarity/context features. No ownership decision
is authorized by either model. Thresholds are selected on validation only.
"""
import argparse
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import hashlib
import json
import math
from pathlib import Path
import re
import time
from bhoomibench.generate import write_json
from bhoomibench.validate import read_rows, validate


def tokens(text):
    return re.findall(r"[^\W\d_]+", str(text).lower(), flags=re.UNICODE)


def train_doc(rows):
    counts=defaultdict(Counter); priors=Counter(); vocab=set()
    for row in rows:
        label=row['document_type']; words=tokens(row['text']); counts[label].update(words)
        priors[label]+=1; vocab.update(words)
    return {'kind':'multinomial_nb','classes':sorted(priors),'counts':dict(counts),'priors':dict(priors),
            'vocabulary':sorted(vocab),'threshold':.70,'minimum_known_fraction':.15}


def doc_predict(model,text):
    words=tokens(text); known=sum(w in model['vocabulary'] for w in words)
    if not words or known/len(words)<model['minimum_known_fraction']:
        return 'unknown',0.0
    scores={}; n=sum(model['priors'].values()); size=max(1,len(model['vocabulary']))
    for label in model['classes']:
        counts=model['counts'][label]; total=sum(counts.values())
        scores[label]=math.log(model['priors'][label]/n)+sum(math.log((counts.get(w,0)+1)/(total+size)) for w in words)
    top=max(scores,key=scores.get); z=sum(math.exp(s-scores[top]) for s in scores.values())
    confidence=1/z
    return (top if confidence>=model['threshold'] else 'unknown'),confidence


def entity_features(a,b):
    def normalize(x): return ' '.join(str(x).casefold().split())
    an,bn=normalize(a.get('name','')),normalize(b.get('name',''))
    same=lambda k: float(bool(a.get(k) and b.get(k)) and normalize(a[k])==normalize(b[k]))
    return [SequenceMatcher(None,an,bn).ratio(), float(set(an.split())==set(bn.split())),
            same('father'),same('parcel'),same('reference')]


def sigmoid(z): return 1/(1+math.exp(-max(-35,min(35,z))))


def train_entity(rows,epochs=300,lr=.2):
    weights=[0.0]*6; loss=[]
    data=[([1]+entity_features(r['a'],r['b']),int(r['same_person'])) for r in rows]
    for epoch in range(epochs):
        grad=[0.0]*6; total=0
        for x,y in data:
            p=sigmoid(sum(w*v for w,v in zip(weights,x)))
            total-=y*math.log(max(p,1e-12))+(1-y)*math.log(max(1-p,1e-12))
            for j,v in enumerate(x): grad[j]+=(p-y)*v
        weights=[w-lr*(g/len(data)+(.001*w if j else 0)) for j,(w,g) in enumerate(zip(weights,grad))]
        if epoch%25==0 or epoch==epochs-1: loss.append({'epoch':epoch,'loss':total/len(data)})
    return {'kind':'logistic_entity','weights':weights,'threshold':.99,
            'features':['name_similarity','same_tokens','same_parent','same_parcel','same_reference'],
            'loss':loss,'epochs':epochs,'learning_rate':lr}


def entity_predict(model,a,b):
    x=[1]+entity_features(a,b)
    p=sigmoid(sum(w*v for w,v in zip(model['weights'],x)))
    # Independent safety gate: similarity never establishes legal identity.
    corroborated=bool(a.get('reference') and a.get('reference')==b.get('reference') and
                      a.get('father') and a.get('father')==b.get('father'))
    return bool(p>=model['threshold'] and corroborated),p


def metrics(actual,predicted):
    labels=sorted(set(actual)|set(predicted),key=str); matrix={str(a):{str(b):0 for b in labels} for a in labels}
    per_class={}; count=len(actual)
    for a,b in zip(actual,predicted): matrix[str(a)][str(b)]+=1
    for label in labels:
        tp=sum(a==label and b==label for a,b in zip(actual,predicted))
        fp=sum(a!=label and b==label for a,b in zip(actual,predicted))
        fn=sum(a==label and b!=label for a,b in zip(actual,predicted))
        precision=tp/(tp+fp) if tp+fp else 0; recall=tp/(tp+fn) if tp+fn else 0
        per_class[str(label)]={'precision':precision,'recall':recall,'f1':2*precision*recall/(precision+recall) if precision+recall else 0,
                               'support':sum(a==label for a in actual)}
    return {'count':count,'accuracy':sum(a==b for a,b in zip(actual,predicted))/count if count else None,
            'macro_f1':sum(v['f1'] for v in per_class.values())/len(per_class) if per_class else None,
            'per_class':per_class,'confusion_matrix':matrix}


def run(dataset,out,epochs=300):
    dataset,out=Path(dataset),Path(out); out.mkdir(parents=True,exist_ok=True)
    validation=validate(dataset)
    if not validation['valid']: raise ValueError(validation)
    docs=read_rows(dataset/'documents.jsonl'); pairs=read_rows(dataset/'entity_pairs.jsonl')
    doc_model=train_doc([r for r in docs if r['split']=='train'])
    entity_model=train_entity([r for r in pairs if r['split']=='train'],epochs=epochs)
    # Select recall-maximizing precision >= .98 threshold on validation data.
    val=[r for r in pairs if r['split']=='validation']; candidates=[]
    for threshold in [i/100 for i in range(50,100)]:
        entity_model['threshold']=threshold
        pred=[entity_predict(entity_model,r['a'],r['b'])[0] for r in val]
        m=metrics([r['same_person'] for r in val],pred); positive=m['per_class'].get('True',{})
        if positive.get('precision',0)>=.98: candidates.append((positive.get('recall',0),threshold))
    entity_model['threshold']=max(candidates,key=lambda x:(x[0],x[1]))[1] if candidates else 1.0
    reports={}
    for name,rows,model,predict,label in [
        ('document',docs,doc_model,lambda m,r:doc_predict(m,r['text']),lambda r:r['document_type']),
        ('entity',pairs,entity_model,lambda m,r:entity_predict(m,r['a'],r['b']),lambda r:r['same_person'])]:
        held=[r for r in rows if r['split']=='test']; start=time.perf_counter()
        predictions=[predict(model,r)[0] for r in held]; elapsed=time.perf_counter()-start
        report=metrics([label(r) for r in held],predictions)
        report.update({'scope':'synthetic test only; no real-world validation','latency_ms_mean':elapsed*1000/max(1,len(held)),
                       'failures':[{'index':i,'expected':label(r),'predicted':p} for i,(r,p) in enumerate(zip(held,predictions)) if label(r)!=p][:20]})
        filename=name+'-v0.1.json'; write_json(out/filename,model)
        reports[name]={'checkpoint':filename,'sha256':hashlib.sha256((out/filename).read_bytes()).hexdigest(),
                       'status':'experimental_not_promoted','model_version':'0.1','evaluation':report}
    result={'dataset_manifest_sha256':hashlib.sha256((dataset/'manifest.json').read_bytes()).hexdigest(),
            'dataset_version':json.loads((dataset/'manifest.json').read_text())['version'],
            'models':reports,'automatically_deployed':False}
    write_json(out/'registry.json',result); return result


if __name__=='__main__':
    p=argparse.ArgumentParser(); p.add_argument('--dataset',required=True);p.add_argument('--out',required=True);p.add_argument('--epochs',type=int,default=300)
    a=p.parse_args(); print(json.dumps(run(**vars(a)),indent=2))
