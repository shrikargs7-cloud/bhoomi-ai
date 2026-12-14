"""Opt-in advisory models only. No runtime training or automatic promotion."""
import hashlib
import json
import os
from pathlib import Path


def document_suggestion(text: str) -> dict:
    configured=os.environ.get('BHOOMI_DOCUMENT_MODEL','')
    expected=os.environ.get('BHOOMI_DOCUMENT_MODEL_SHA256','')
    if not configured or not expected:
        return {'status':'not_configured','label':'unknown','reason':'Experimental classifier is opt-in'}
    try:
        data=Path(configured).read_bytes()
        if hashlib.sha256(data).hexdigest()!=expected:
            return {'status':'unavailable','label':'unknown','reason':'Checkpoint hash mismatch'}
        model=json.loads(data)
        if model.get('kind')!='multinomial_nb': raise ValueError('Unsupported model schema')
        from bhoomibench.train import doc_predict
        label,score=doc_predict(model,text)
        return {'status':'experimental_advice','label':label,'score':score,
                'model_sha256':expected,'reason':'Synthetic baseline; never overrides verified document classification'}
    except (OSError,ValueError,KeyError,TypeError,ZeroDivisionError,OverflowError):
        return {'status':'unavailable','label':'unknown','reason':'Model unavailable or incompatible; existing parser remains active'}
