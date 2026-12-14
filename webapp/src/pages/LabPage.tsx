import React, { useEffect, useState } from 'react';
import { useBhoomi } from '../context/BhoomiContext';

export const LabPage: React.FC = () => {
  const { apiFetch } = useBhoomi();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    apiFetch('/lab/inventory').then(async res => {
      if (!res.ok) throw new Error(res.status === 403 ? 'Administrator access required.' : `Unable to load experiments (${res.status}).`);
      const value = await res.json(); if (active) setData(value);
    }).catch(e => { if (active) setError(String(e.message)); });
    return () => { active = false; };
  }, [apiFetch]);
  if (error) return <p role="alert" className="p-8">{error}</p>;
  if (!data) return <p role="status" className="p-8">Loading experiments…</p>;
  const models = data.registry.data?.models || {};
  return <section className="mx-auto max-w-6xl p-6 space-y-5">
    <h1 className="text-2xl font-bold">Bhoomi Lab</h1>
    <p className="rounded-lg bg-amber-100 p-4">Synthetic experiments only. These metrics do not measure performance on real land records. Models have not been promoted to production.</p>
    <h2 className="text-xl font-semibold">Dataset inventory</h2>
    {data.dataset.data ? <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{Object.entries(data.dataset.data.counts).map(([k,v]) => <div key={k} className="rounded-lg border bg-white p-4"><dt>{k.replace(/_/g,' ')}</dt><dd className="text-xl font-semibold">{String(v)}</dd></div>)}</dl> : <p>Not generated.</p>}
    <p>Dataset validation: {data.validation.data?.valid === true ? 'Passed' : 'Not evaluated or failed'}</p>
    <h2 className="text-xl font-semibold">Measured model results</h2>
    {Object.keys(models).length === 0 && <p>Not evaluated.</p>}
    {Object.entries(models).map(([name, value]) => {
      const model: any = value; const e = model.evaluation;
      return <article key={name} className="rounded-xl border bg-white p-5 space-y-3">
        <h3 className="font-bold">{name} · v{model.model_version}</h3><p>{model.status}</p>
        <p>Test examples: {e?.count ?? 'Not evaluated'} · Macro F1: {e?.macro_f1 == null ? 'Not evaluated' : e.macro_f1.toFixed(3)} · Mean inference: {e?.latency_ms_mean?.toFixed(3) ?? 'Not evaluated'} ms</p>
        <details><summary className="cursor-pointer">Confusion matrix</summary><div className="overflow-auto"><table className="text-sm"><thead><tr><th>Actual / predicted</th>{Object.keys(e?.confusion_matrix || {}).map(k => <th key={k} className="p-2">{k}</th>)}</tr></thead><tbody>{Object.entries(e?.confusion_matrix || {}).map(([k,row]) => <tr key={k}><th className="p-2">{k}</th>{Object.entries(row as Record<string,number>).map(([label,n]) => <td key={label} className="border p-2">{n}</td>)}</tr>)}</tbody></table></div></details>
        <p className="break-all text-xs">Checkpoint SHA-256: {model.sha256}</p>
      </article>;
    })}
  </section>;
};
