import React, { useState } from 'react';
import {
  Sliders,
  Layers,
  BarChart2,
  CheckCircle2,
  TrendingUp,
  Cpu,
  RefreshCw,
  Info,
  Filter,
  Check,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

export const LabEvaluationPage: React.FC = () => {
  const { showToast } = useBhoomi();
  const [activeMetric, setActiveMetric] = useState('Confusion Matrix');
  const [iouThreshold, setIouThreshold] = useState(0.5);
  const [confThreshold, setConfThreshold] = useState(0.65);
  const [selectedModel, setSelectedModel] = useState('ML-DOC-v3 (Ensemble)');

  const metricsMenu = [
    'Summary',
    'Outcome',
    'Average Precision',
    'Precision',
    'Recall',
    'F1 Score',
    'Metric Correlation',
    'Metric Performance',
    'Precision-Recall Curve',
    'Average IOU',
    'IOU Distribution',
    'Confusion Matrix',
  ];

  // 5 classes for BhoomiAI Land Document Classification
  const classes = ['RTC Form 16', 'Sale Deed', 'Mutation Extract', 'Encumbrance Cert', 'Mortgage Discharge'];

  // Matrix values [Row = True Label, Col = Predicted]
  const confusionData = [
    [5686, 112, 117, 165, 34], // RTC
    [18, 4205, 62, 28, 12],    // Sale Deed
    [41, 14, 2880, 44, 22],    // Mutation Extract
    [56, 10, 18, 1445, 138],   // Encumbrance Cert
    [12, 8, 24, 82, 1980],     // Mortgage Discharge
  ];

  const getCellColor = (rowIdx: number, colIdx: number, val: number) => {
    if (rowIdx === colIdx) {
      // True positive
      return 'bg-emerald-600/85 text-white font-bold hover:bg-emerald-500';
    }
    if (val === 0) return 'bg-stone-800/40 text-stone-500';
    if (val < 50) return 'bg-amber-600/50 text-stone-200 hover:bg-amber-600/70';
    return 'bg-rose-600/60 text-white hover:bg-rose-600/80';
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-stone-200">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 tracking-tight flex items-center gap-2">
            <span>Bhoomi Lab — ML Model Evaluation</span>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
              BhoomiBench v3.0
            </span>
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Independently labelled synthetic benchmark, confusion matrix heatmaps & threshold calibration.
          </p>
        </div>
      </div>

      {/* Main Workspace (Image 7 Layout) */}
      <div className="bg-stone-900 rounded-3xl border border-stone-800 text-stone-100 p-6 shadow-2xl grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Sidebar: Metrics List */}
        <div className="lg:col-span-2 border-r border-stone-800 pr-4 space-y-1">
          <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-3">Metrics</span>
          {metricsMenu.map((m) => (
            <button
              key={m}
              onClick={() => setActiveMetric(m)}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition ${
                activeMetric === m
                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 shadow-sm'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/50'
              }`}
            >
              {m}
              {m === 'Confusion Matrix' && (
                <span className="ml-1.5 px-1.5 py-0.2 rounded text-[9px] bg-emerald-900 text-emerald-300">Active</span>
              )}
            </button>
          ))}
        </div>

        {/* Center Pane: Interactive Confusion Matrix Heatmap */}
        <div className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-base text-white">Confusion Matrix</h3>
                <p className="text-xs text-stone-400">Predicted Class (Horizontal) vs Ground Truth Label (Vertical)</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-stone-800 border border-stone-700 text-stone-300">
                Macro F1: <strong className="text-emerald-400">0.964</strong>
              </span>
            </div>

            {/* Matrix Container */}
            <div className="overflow-x-auto p-2 bg-stone-950 rounded-2xl border border-stone-800/80">
              <table className="w-full text-center text-xs border-collapse">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-stone-500 text-[10px] uppercase">True \ Pred</th>
                    {classes.map((cls, idx) => (
                      <th key={idx} className="p-2 text-stone-400 font-semibold text-[10px] max-w-[80px] truncate">
                        {cls}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {classes.map((rowCls, rIdx) => (
                    <tr key={rIdx}>
                      <td className="p-2 text-left font-semibold text-stone-300 text-[10px] whitespace-nowrap">
                        {rowCls}
                      </td>
                      {confusionData[rIdx].map((val, cIdx) => (
                        <td key={cIdx} className="p-1">
                          <div
                            className={`p-3 rounded-lg cursor-pointer transition text-xs ${getCellColor(
                              rIdx,
                              cIdx,
                              val
                            )}`}
                            title={`True: ${rowCls} | Pred: ${classes[cIdx]} | Count: ${val}`}
                          >
                            {val.toLocaleString()}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Quick Metrics Footer */}
          <div className="grid grid-cols-4 gap-3 mt-6 pt-4 border-t border-stone-800 text-center text-xs">
            <div className="bg-stone-800/50 p-2.5 rounded-xl border border-stone-700">
              <span className="text-[10px] text-stone-400 block">Overall Accuracy</span>
              <span className="text-base font-bold text-emerald-400">96.8%</span>
            </div>
            <div className="bg-stone-800/50 p-2.5 rounded-xl border border-stone-700">
              <span className="text-[10px] text-stone-400 block">Mean Precision</span>
              <span className="text-base font-bold text-emerald-400">95.9%</span>
            </div>
            <div className="bg-stone-800/50 p-2.5 rounded-xl border border-stone-700">
              <span className="text-[10px] text-stone-400 block">Mean Recall</span>
              <span className="text-base font-bold text-emerald-400">97.1%</span>
            </div>
            <div className="bg-stone-800/50 p-2.5 rounded-xl border border-stone-700">
              <span className="text-[10px] text-stone-400 block">Mean Latency</span>
              <span className="text-base font-bold text-sky-400">32ms</span>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Prediction Set & Threshold Sliders */}
        <div className="lg:col-span-3 border-l border-stone-800 pl-4 space-y-6">
          <div>
            <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block mb-2">
              Prediction Set
            </span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full bg-stone-800 border border-stone-700 rounded-xl p-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
            >
              <option>ML-DOC-v3 (Ensemble)</option>
              <option>ML-OCR-Kannada (CRNN)</option>
              <option>ML-ENTITY-Matcher</option>
              <option>ML-GEO-Shapely</option>
            </select>
          </div>

          <div className="space-y-2 text-xs text-stone-300 bg-stone-800/40 p-3 rounded-xl border border-stone-800">
            <div className="flex justify-between">
              <span className="text-stone-400">No. of Frames:</span>
              <span className="font-semibold text-white">8,736</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">No. of Labels:</span>
              <span className="font-semibold text-white">42,251</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-400">No. of Predictions:</span>
              <span className="font-semibold text-white">39,362</span>
            </div>
          </div>

          {/* Interactive Threshold Sliders (Image 7) */}
          <div className="space-y-4">
            <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider block">
              Prediction Thresholds
            </span>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-stone-400">IOU Threshold</span>
                <span className="font-bold text-emerald-400">{iouThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.9"
                step="0.05"
                value={iouThreshold}
                onChange={(e) => setIouThreshold(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-stone-400">Min Confidence Threshold</span>
                <span className="font-bold text-emerald-400">{confThreshold.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="0.95"
                step="0.05"
                value={confThreshold}
                onChange={(e) => setConfThreshold(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              onClick={() => showToast(`Applied IOU ${iouThreshold.toFixed(2)} & Confidence ${confThreshold.toFixed(2)} thresholds to BhoomiBench.`, 'ok')}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md transition flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Apply Thresholds</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
