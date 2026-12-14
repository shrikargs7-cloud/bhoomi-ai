import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Cpu,
  MapPin,
  FileText,
  CheckCircle2,
  Lock,
  ArrowRight,
  TrendingUp,
  Scale,
  Building,
  Users,
  Compass,
  Download,
  Globe,
  Sparkles,
} from 'lucide-react';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const [activePersona, setActivePersona] = useState<'farmers' | 'lenders' | 'legal'>('farmers');

  return (
    <div className="min-h-screen bg-[#07170e] text-stone-100 selection:bg-emerald-500 selection:text-white">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[#07170e]/80 border-b border-emerald-950/60 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-emerald-400 flex items-center justify-center text-white shadow-lg shadow-emerald-950">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight text-white block">
                Bhoomi<span className="text-emerald-400">AI</span> 3.0
              </span>
              <span className="text-[9px] uppercase tracking-widest text-emerald-300 font-bold">
                Land Intelligence Platform
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs font-semibold text-stone-300">
            <a href="#solutions" className="hover:text-emerald-400 transition">
              Solutions
            </a>
            <a href="#how-it-works" className="hover:text-emerald-400 transition">
              How It Works
            </a>
            <a href="#technology" className="hover:text-emerald-400 transition">
              Technology
            </a>
            <a href="#security" className="hover:text-emerald-400 transition">
              Security & Privacy
            </a>
            <a href="#faq" className="hover:text-emerald-400 transition">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/overview')}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950 transition flex items-center gap-1.5"
            >
              <span>Launch Enterprise App</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative px-6 pt-20 pb-28 overflow-hidden text-center">
        {/* Subtle radial glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-emerald-600/15 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-4xl mx-auto relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs font-semibold mb-6">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>Elimination Round Finalist · 16 Deterministic Rules & PostGIS Intelligence</span>
          </div>

          <h1 className="text-4xl md:text-6xl font-extrabold text-white tracking-tight leading-tight mb-6">
            Transforming Land Records into{' '}
            <span className="bg-gradient-to-r from-emerald-400 via-emerald-300 to-teal-200 bg-clip-text text-transparent">
              Bankable Certainty
            </span>
          </h1>

          <p className="text-base md:text-lg text-stone-300 max-w-2xl mx-auto mb-10 leading-relaxed font-normal">
            BhoomiAI 3.0 delivers evidence-backed land title verification, spatial overlap detection, and agricultural
            collateral intelligence in under 45 seconds.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={() => navigate('/overview')}
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-bold text-sm shadow-xl shadow-emerald-950 transition flex items-center justify-center gap-2"
            >
              <span>Explore Live Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => navigate('/evidence-studio')}
              className="w-full sm:w-auto px-6 py-3.5 rounded-2xl bg-stone-900/80 hover:bg-stone-800 border border-emerald-900/60 text-white font-semibold text-sm transition flex items-center justify-center gap-2"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              <span>Evidence Studio</span>
            </button>
          </div>
        </div>
      </section>

      {/* Solutions Switcher Section */}
      <section id="solutions" className="px-6 py-20 bg-[#06140c] border-y border-emerald-950/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">Tailored Solutions</span>
            <h2 className="text-3xl font-extrabold text-white mt-2">Built for the Complete Agricultural Ecosystem</h2>
          </div>

          {/* Persona Pills */}
          <div className="flex justify-center gap-3 mb-12">
            <button
              onClick={() => setActivePersona('farmers')}
              className={`px-5 py-2.5 rounded-2xl text-xs font-bold transition flex items-center gap-2 ${
                activePersona === 'farmers'
                  ? 'bg-emerald-600 text-white shadow-lg'
                  : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>For Farmers (Kisan)</span>
            </button>
            <button
              onClick={() => setActivePersona('lenders')}
              className={`px-5 py-2.5 rounded-2xl text-xs font-bold transition flex items-center gap-2 ${
                activePersona === 'lenders'
                  ? 'bg-emerald-600 text-white shadow-lg'
                  : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
              }`}
            >
              <Building className="w-4 h-4" />
              <span>For Lenders & NBFCs</span>
            </button>
            <button
              onClick={() => setActivePersona('legal')}
              className={`px-5 py-2.5 rounded-2xl text-xs font-bold transition flex items-center gap-2 ${
                activePersona === 'legal'
                  ? 'bg-emerald-600 text-white shadow-lg'
                  : 'bg-stone-900 text-stone-400 hover:text-white border border-stone-800'
              }`}
            >
              <Scale className="w-4 h-4" />
              <span>For Legal & Revenue Officers</span>
            </button>
          </div>

          {/* Persona Content Display */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {activePersona === 'farmers' && (
              <>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <Globe className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Kannada-First Audio Advice</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Zero technical jargon. Complex land revenue rules and encumbrances are read aloud in simple Kannada
                    or English.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Instant Mortgage Clarity</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Check whether your bank loan release or discharge deed has officially cleared on your Pahani record.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Fast Bank Loan Sanctions</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Download an institutional Title Health Certificate to access formal Kisan Credit Card (KCC) loans in
                    days instead of weeks.
                  </p>
                </div>
              </>
            )}

            {activePersona === 'lenders' && (
              <>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Zero-Fraud Due Diligence</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Evaluate 16 deterministic discrepancy checks (R1–R16) including PTCL Act, succession splits, and
                    encumbrances.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Under 45s Turnaround</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Eliminate 18-day manual title investigation bottlenecks. Receive comprehensive collateral risk
                    reports instantly.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <Lock className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Haircut & LTV Monitoring</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Automated Basel III and RBI-aligned risk weighting, collateral pool haircuts, and loan covenant
                    monitoring.
                  </p>
                </div>
              </>
            )}

            {activePersona === 'legal' && (
              <>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <Scale className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Cryptographic Audit Trails</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Strict evidence-bound reviewer verification. Every approval or rejection binds to specific document
                    hashes.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Shapely Geo-Overlap Check</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Detect exact cadastral boundary overlaps, coordinate slivers, and self-intersecting polygon anomalies.
                  </p>
                </div>
                <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
                  <div className="w-10 h-10 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center text-emerald-400 mb-4">
                    <FileText className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-white text-base mb-2">Precedent Legal Retrieval</h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Ground every finding in authentic Karnataka Land Revenue Act 1964 and high court jurisprudence.
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="px-6 py-20 bg-[#07170e] border-b border-emerald-950/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">Zero-TPA Workflow</span>
            <h2 className="text-3xl font-extrabold text-white mt-2">How BhoomiAI Eliminates Middlemen in 4 Steps</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            {[
              { step: '01', title: 'Scan or Upload Land Records', desc: 'Upload RTC (Pahani), Sale Deed, EC Form 15/16, or a manual dataset via mobile camera or PDF.' },
              { step: '02', title: 'Deterministic R1–R16 Audit', desc: 'Checks extent vs. Akarband, Column 11 mortgages, PTCL Sec. 4 grants, and heir lineage without LLM hallucination.' },
              { step: '03', title: 'Transparent Market Valuation', desc: 'Compares Kaveri 2.0 Guidance Value against verified Sub-Registrar deed comparables and GIS boundaries.' },
              { step: '04', title: 'Direct Escrow or Bank Sanction', desc: 'Farmers sell directly to pre-screened FPOs/buyers with 0% broker commission, or banks approve KCC/collateral loans in 45s.' },
            ].map((item) => (
              <div key={item.step} className="bg-stone-900/60 p-5 rounded-2xl border border-stone-800 space-y-2">
                <span className="text-xs font-mono font-bold text-emerald-400">STEP {item.step}</span>
                <h3 className="font-bold text-white text-sm">{item.title}</h3>
                <p className="text-xs text-stone-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Technology Section */}
      <section id="technology" className="px-6 py-20 bg-[#06140c] border-b border-emerald-950/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">Engineering Architecture</span>
            <h2 className="text-3xl font-extrabold text-white mt-2">Deterministic Legal Engine + Geospatial Intelligence</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
              <Cpu className="w-6 h-6 text-emerald-400 mb-3" />
              <h3 className="font-bold text-white text-base mb-2">16 Deterministic Rules (R1–R16)</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Covers negated Kannada/English mortgage releases (R8), extent variances (R2/R12G), PTCL Sec. 4 non-alienation (R14), and phonetic heir continuity (R4).
              </p>
            </div>
            <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
              <MapPin className="w-6 h-6 text-emerald-400 mb-3" />
              <h3 className="font-bold text-white text-base mb-2">Shapely Cadastral GIS QA</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Computes exact digital polygon area (m² and Acres/Guntas), detects neighbor overlaps, and tracks 40-year Phodi/Hissa boundary mutations.
              </p>
            </div>
            <div className="bg-stone-900/60 p-6 rounded-2xl border border-stone-800">
              <TrendingUp className="w-6 h-6 text-emerald-400 mb-3" />
              <h3 className="font-bold text-white text-base mb-2">Basel III &amp; Ind-AS 109 Risk Engine</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Generates BhoomiScore (300–900), LTV, DSCR, PD/LGD, SARFAESI Sec. 31(i) enforceability, and CERSAI/MODT readiness packs for institutional lenders.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security & Privacy Section */}
      <section id="security" className="px-6 py-20 bg-[#07170e] border-b border-emerald-950/60">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-4">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">Security &amp; Privacy</span>
            <h2 className="text-3xl font-extrabold text-white">Evidence-Bound Verification &amp; Cryptographic Integrity</h2>
            <p className="text-xs text-stone-300 leading-relaxed">
              Every uploaded land document undergoes strict magic-byte validation, SHA-256 hashing, and prompt-injection quarantine. Private cases are strictly isolated from synthetic demo data.
            </p>
          </div>
          <div className="bg-stone-900/70 border border-emerald-900/60 rounded-2xl p-6 space-y-3 text-xs text-stone-300">
            <div className="flex items-center gap-2.5"><Lock className="w-4 h-4 text-emerald-400 shrink-0" /><span>SHA-256 tamper-evident document hashes &amp; immutable audit logs</span></div>
            <div className="flex items-center gap-2.5"><ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" /><span>Role-based access control derived server-side from JWT tokens</span></div>
            <div className="flex items-center gap-2.5"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /><span>Independent platform — clearly disclosed as not an official government portal</span></div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="px-6 py-20 bg-[#06140c]">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-10">
            <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest">FAQ</span>
            <h2 className="text-3xl font-extrabold text-white mt-2">Frequently Asked Questions</h2>
          </div>
          <div className="space-y-3 text-xs">
            {[
              { q: 'Is BhoomiAI an official Karnataka Government website?', a: 'No. BhoomiAI is an independent land intelligence and due-diligence platform designed to help farmers, buyers, and lenders verify land records and eliminate brokerage middlemen.' },
              { q: 'How does BhoomiAI eliminate Third-Party Agents (TPAs)?', a: 'By automating RTC/Pahani title checks, transparently benchmarking Guidance Value vs. Fair Market Value, and connecting landowners directly with pre-screened buyers via Zero-TPA Escrow.' },
              { q: 'Can I upload my own manual land dataset to test the analytics?', a: 'Yes. Sign in or enable a private case in the Kisan Hub or Documents page to upload PDFs, scanned images, or JSON/CSV manual datasets and run the live R1–R16 analytics pipeline.' },
            ].map((item) => (
              <div key={item.q} className="bg-stone-900/60 p-5 rounded-2xl border border-stone-800 space-y-1.5">
                <h3 className="font-bold text-white text-sm">{item.q}</h3>
                <p className="text-stone-400 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Footer */}
      <footer className="px-6 py-12 text-center border-t border-emerald-950/60">
        <p className="text-xs text-stone-500 mb-4">
          BhoomiAI 3.0 Enterprise Platform · Independent Land Title Due Diligence & Collateral Verification System.
        </p>
        <div className="flex justify-center gap-4">
          <button
            onClick={() => navigate('/overview')}
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg transition"
          >
            Enter Platform Workspace
          </button>
        </div>
      </footer>
    </div>
  );
};
