# Experimental model cards

No model in this delivery is a legal authority or approved for production.

## document v0.1
- Checkpoint: `models/experimental/document-v0.1.json`
- SHA-256: `f977410101b105405e08d10c8d2105fdd0e9b27b7d0de5455f52d9e9d0b7be96`
- Test examples: 108; accuracy: 1.0000; macro F1: 1.0000.
- Mean measured inference latency: 0.0481 ms in this run.
- Validation/test split is separate from training. Metrics and confusion matrices are in `registry.json`.

## entity v0.1
- Checkpoint: `models/experimental/entity-v0.1.json`
- SHA-256: `e0ac4ebf74c8a250eb2e2197e87661a2e533ffd73669beadfe564990e5325fc6`
- Test examples: 90; accuracy: 1.0000; macro F1: 1.0000.
- Mean measured inference latency: 0.0136 ms in this run.
- Validation/test split is separate from training. Metrics and confusion matrices are in `registry.json`.

The document model is multinomial Naive Bayes on simple, explicitly headed synthetic text. Perfect performance on this easy corpus is expected and gives no evidence of OCR quality or accuracy on real land records. Unknown-token and confidence gates abstain on unsupported input, but out-of-distribution calibration remains unvalidated.

The entity model is regularized logistic regression on name similarity, token equality, parent/parcel equality and corroborating references. A separate reference/parent safety gate prevents name-only merge suggestions. The generated positives/negatives are simplistic; real transliteration, missing IDs, noisy OCR and hard negatives require proper field evaluation. Suggestions never automatically alter ownership.

Optional document inference requires both checkpoint path and SHA-256; otherwise the existing parser continues. No automatic registry promotion occurs. Quality CNNs, OCR fine-tuning, land-cover models and real transaction valuation models were not trained.
