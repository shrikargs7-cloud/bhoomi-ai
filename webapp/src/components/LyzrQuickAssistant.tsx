import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, Send, Volume2, FileText, ArrowRight, Bot } from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';

interface QuickPrompt {
  label: string;
  query: string;
  lang?: 'en' | 'kn' | 'hi';
}

interface CitationItem {
  rule_id: string;
  document_id?: string | null;
  document_name?: string | null;
  page?: number;
  excerpt: string;
}

interface QuickReply {
  mode: 'lyzr_live' | 'local_preview';
  routed_workers: string[];
  reply: string;
  language: string;
  grounded_citations: CitationItem[];
}

interface LyzrQuickAssistantProps {
  persona: 'farmer' | 'banker' | 'auditor';
  title: string;
  subtitle: string;
  defaultLang?: 'en' | 'kn' | 'hi';
  prompts: QuickPrompt[];
}

export const LyzrQuickAssistant: React.FC<LyzrQuickAssistantProps> = ({
  persona,
  title,
  subtitle,
  defaultLang = 'en',
  prompts,
}) => {
  const navigate = useNavigate();
  const { activeCase, apiFetch, openEvidence, showToast } = useBhoomi();

  const [isLive, setIsLive] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QuickReply | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch('/lyzr/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.mode === 'lyzr_live') {
          setIsLive(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const askLyzr = async (q: string, langOverride?: 'en' | 'kn' | 'hi') => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setQuestion(trimmed);
    setLoading(true);
    try {
      const targetLang = langOverride || defaultLang;
      const res = await apiFetch('/lyzr/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_id: activeCase?.case_id || '',
          query: trimmed,
          persona,
          language: targetLang,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        showToast(err.detail || 'Unable to run Lyzr AI right now.', 'err');
        return;
      }
      const data = await res.json();
      setResult(data as QuickReply);
      if (data.mode === 'lyzr_live') setIsLive(true);
    } catch {
      showToast('Failed to reach Lyzr AI assistant.', 'err');
    } finally {
      setLoading(false);
    }
  };

  const speak = async (text: string, langCode: string) => {
    const cleaned = text.replace(/[#*`>-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 750);
    if (!cleaned) return;
    try {
      const res = await fetch('/api/neural-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleaned, lang: langCode, rate: 1.12 }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
        return;
      }
    } catch {
      // fallback to browser speechSynthesis
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast('Browser speech playback is unavailable.', 'warn');
      return;
    }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(cleaned);
    utt.lang = langCode === 'kn' ? 'kn-IN' : langCode === 'hi' ? 'hi-IN' : 'en-IN';
    window.speechSynthesis.speak(utt);
  };

  return (
    <section className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900 px-3 py-1 text-[11px] font-bold text-white">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              <span>{isLive ? 'Lyzr Live AI' : 'Grounded AI'}</span>
            </span>
            <span className="text-xs font-semibold text-slate-500">
              Survey {activeCase?.survey_number || '84/1'} · 4-Agent Assistant
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Bot className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{title}</span>
          </h2>
          <p className="text-xs text-slate-600">{subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/lyzr')}
          className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-900 transition cursor-pointer shrink-0"
        >
          <span>Open Full Lyzr Hub</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* One-click quick prompts */}
      <div className="flex flex-wrap gap-2">
        {prompts.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={loading}
            onClick={() => askLyzr(p.query, p.lang)}
            className="rounded-xl border border-emerald-200 bg-white hover:bg-emerald-700 hover:text-white px-3 py-1.5 text-xs font-bold text-emerald-950 transition cursor-pointer disabled:opacity-50"
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Question input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askLyzr(question);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask any question about this parcel, Form 21 steps, or bank readiness..."
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs sm:text-sm font-bold text-white disabled:opacity-50 cursor-pointer shrink-0"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{loading ? 'Thinking...' : 'Ask Lyzr AI'}</span>
        </button>
      </form>

      {/* Live Response */}
      {result && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900 uppercase">
                {result.mode === 'lyzr_live' ? 'LYZR LIVE' : 'Grounded Preview'}
              </span>
              <span className="text-[11px] font-bold text-slate-600">
                Workers: {result.routed_workers.join(' + ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => speak(result.reply, result.language || defaultLang)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5 text-emerald-700" />
              <span>Speak</span>
            </button>
          </div>

          <div className="whitespace-pre-wrap font-sans text-xs sm:text-[13px] text-slate-800 leading-relaxed">
            {result.reply}
          </div>

          {result.grounded_citations.length > 0 && (
            <div className="border-t border-slate-100 pt-2.5 flex flex-wrap gap-1.5">
              {result.grounded_citations.slice(0, 4).map((cit, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    if (cit.document_id) {
                      openEvidence({
                        documentId: cit.document_id,
                        documentName: cit.document_name || 'Document',
                        page: cit.page || 1,
                        highlightText: cit.excerpt,
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-700 hover:text-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                >
                  <FileText className="h-3 w-3" />
                  <span>
                    {cit.rule_id}: {cit.document_name} (p.{cit.page || 1})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
