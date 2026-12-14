import React, { useState, useEffect } from 'react';
import { 
  Play, Pause, RotateCcw, Clock, Layers, Sparkles, 
  MapPin, AlertCircle, CheckCircle2, ChevronRight, Eye, ShieldCheck
} from 'lucide-react';

interface MutationStage {
  year: number;
  date: string;
  mutationNo: string;
  title: string;
  description: string;
  surveyNos: string[];
  totalAreaSqM: number;
  acresGuntas: string;
  polygonColor: string;
  parties: string;
}

const MUTATION_TIMELINE: MutationStage[] = [
  {
    year: 1984,
    date: '14-Aug-1984',
    mutationNo: 'MR-12/1984-85',
    title: 'Ancestral Joint Family Parent Parcel (Sy No. 84)',
    description: 'Original unified ancestral survey parcel held under joint Hindu undivided family khata.',
    surveyNos: ['84 (Unified)'],
    totalAreaSqM: 5623.16,
    acresGuntas: '5 Acres 23 Guntas',
    polygonColor: '#38bdf8', // sky-400
    parties: 'Late Dodda Venkataramanappa'
  },
  {
    year: 2004,
    date: '22-Nov-2004',
    mutationNo: 'MR-45/2004-05',
    title: 'Family Partition & Boundary Subdivision (84/1 & 84/2)',
    description: 'Registered partition deed #4912 subdividing the parent parcel into two independent revenue hissas.',
    surveyNos: ['84/1 (Branch A)', '84/2 (Branch B)'],
    totalAreaSqM: 3488.66,
    acresGuntas: '3 Acres 18 Guntas (Hissa 1)',
    polygonColor: '#fbbf24', // amber-400
    parties: 'Partition between Ramaiah & Govindappa'
  },
  {
    year: 2021,
    date: '08-Mar-2021',
    mutationNo: 'MR-89/2020-21',
    title: 'Current Digitized Cadastral Hissa (Sy No. 84/1B)',
    description: 'Post-DILRMP digital survey mutation. Verified clean boundary with GIS Shapely polygon match.',
    surveyNos: ['84/1B (Active)'],
    totalAreaSqM: 1735.62,
    acresGuntas: '4 Acres 12 Guntas (Net Cultivated)',
    polygonColor: '#10b981', // emerald-500
    parties: 'Ramesh H. Gowda (Current Landowner)'
  }
];

export const CadastralTimeLapseModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const [currentIdx, setCurrentIdx] = useState(2);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    let timer: any;
    if (isPlaying) {
      timer = setInterval(() => {
        setCurrentIdx(prev => (prev + 1) % MUTATION_TIMELINE.length);
      }, 2500);
    }
    return () => clearInterval(timer);
  }, [isPlaying]);

  if (!isOpen) return null;

  const activeStage = MUTATION_TIMELINE[currentIdx];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="bg-slate-900 px-6 py-5 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30">
              <Clock className="h-6 w-6 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">40-Year Cadastral Boundary Mutation Time-Lapse</h3>
                <span className="rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold">
                  DILRMP / Bhoomi Sync
                </span>
              </div>
              <p className="text-xs text-slate-400">Watch automated boundary mutations from 1984 Joint Family to 2021 Digitized Hissa</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          
          {/* Visual Canvas Representation */}
          <div className="relative h-64 w-full rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center">
            {/* Satellite Base Simulation */}
            <div className="absolute inset-0 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px] opacity-40"></div>
            
            {/* Dynamic Polygon Graphic */}
            <div className="relative z-10 flex flex-col items-center justify-center transition-all duration-700">
              <svg width="320" height="200" viewBox="0 0 320 200" className="drop-shadow-2xl">
                {currentIdx === 0 && (
                  <polygon 
                    points="40,30 280,40 260,170 60,160" 
                    fill="rgba(56, 189, 248, 0.35)" 
                    stroke="#38bdf8" 
                    strokeWidth="3"
                    className="transition-all duration-700 animate-in zoom-in-95"
                  />
                )}
                {currentIdx === 1 && (
                  <>
                    <polygon 
                      points="40,30 170,35 150,165 60,160" 
                      fill="rgba(251, 191, 36, 0.4)" 
                      stroke="#fbbf24" 
                      strokeWidth="3"
                    />
                    <polygon 
                      points="175,35 280,40 260,170 155,165" 
                      fill="rgba(148, 163, 184, 0.2)" 
                      stroke="#94a3b8" 
                      strokeDasharray="4 4"
                      strokeWidth="2"
                    />
                  </>
                )}
                {currentIdx === 2 && (
                  <>
                    <polygon 
                      points="40,30 135,33 125,163 60,160" 
                      fill="rgba(16, 185, 129, 0.5)" 
                      stroke="#10b981" 
                      strokeWidth="3.5"
                    />
                    <polygon 
                      points="140,33 170,35 150,165 130,163" 
                      fill="rgba(148, 163, 184, 0.15)" 
                      stroke="#64748b" 
                      strokeDasharray="3 3"
                    />
                    <polygon 
                      points="175,35 280,40 260,170 155,165" 
                      fill="rgba(148, 163, 184, 0.1)" 
                      stroke="#475569" 
                      strokeDasharray="3 3"
                    />
                  </>
                )}
              </svg>

              <div className="absolute top-3 left-4 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-xs font-mono text-white flex items-center gap-2">
                <span className="h-2 w-2 rounded-full animate-ping" style={{ backgroundColor: activeStage.polygonColor }}></span>
                <span>Active Year: <strong>{activeStage.year}</strong></span>
              </div>

              <div className="absolute bottom-3 right-4 bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 text-xs font-mono text-emerald-400">
                Area: {activeStage.acresGuntas} ({activeStage.totalAreaSqM} m²)
              </div>
            </div>
          </div>

          {/* Stepper Timeline Buttons */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {MUTATION_TIMELINE.map((stage, idx) => (
              <button
                key={stage.year}
                onClick={() => {
                  setCurrentIdx(idx);
                  setIsPlaying(false);
                }}
                className={`p-3.5 rounded-xl border text-left transition flex flex-col justify-between ${
                  currentIdx === idx
                    ? 'border-emerald-500 bg-emerald-50/70 shadow-sm ring-1 ring-emerald-400'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-900">{stage.year}</span>
                    <span className="font-mono text-[10px] text-slate-500">{stage.date}</span>
                  </div>
                  <p className="text-xs font-bold text-slate-800 mt-1 line-clamp-1">{stage.title}</p>
                </div>
                <div className="mt-2 text-[11px] font-mono text-emerald-700 font-semibold">
                  {stage.mutationNo}
                </div>
              </button>
            ))}
          </div>

          {/* Detailed Mutation Audit Card */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 text-sm">{activeStage.title}</span>
              <span className="font-mono text-emerald-700 font-semibold bg-emerald-100/60 px-2.5 py-0.5 rounded">
                {activeStage.mutationNo}
              </span>
            </div>
            <p className="text-slate-600 leading-relaxed">{activeStage.description}</p>
            <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200 text-[11px]">
              <div>
                <span className="text-slate-400">Parties Involved:</span>
                <p className="font-semibold text-slate-800">{activeStage.parties}</p>
              </div>
              <div>
                <span className="text-slate-400">Shapely Geometry Verification:</span>
                <p className="font-semibold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> 100% Boundary Closure
                </p>
              </div>
            </div>
          </div>

          {/* Time-Lapse Player Controls */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm transition"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {isPlaying ? 'Pause Time-Lapse' : 'Auto Play 40-Year Evolution'}
              </button>
              <button
                onClick={() => setCurrentIdx(0)}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"
                title="Restart from 1984"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs"
            >
              Done
            </button>
          </div>

        </div>

      </div>
    </div>
  );
};
