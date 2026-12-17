import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBhoomi } from '../context/BhoomiContext';
import { describeAssessment } from '../types/bhoomi';

/** Browser-dependent accessibility aid. No commands can write or verify data. */
export const VoicePage: React.FC = () => {
  const { activeCase, lang, apiFetch } = useBhoomi();
  const navigate = useNavigate();
  const [consent, setConsent] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [lyzrLoading, setLyzrLoading] = useState(false);
  const [lyzrReply, setLyzrReply] = useState<{ mode: string; workers: string[]; reply: string } | null>(null);
  const recognition = useRef<any>(null);
  const kn = lang === 'kn';
  useEffect(() => () => { recognition.current?.abort(); window.speechSynthesis?.cancel(); }, []);
  const start = () => {
    setError('');
    const BrowserRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!consent) { setError('Consent is required before starting browser speech recognition.'); return; }
    if (!BrowserRecognition) { setError('Speech recognition is unavailable in this browser. Type your request below.'); return; }
    const r = new BrowserRecognition(); recognition.current = r;
    r.lang = kn ? 'kn-IN' : 'en-IN'; r.interimResults = false; r.continuous = false;
    r.onresult = (event: any) => setTranscript(event.results[0][0].transcript);
    r.onerror = (event: any) => { setError(`Microphone or speech service unavailable: ${event.error}. You can type instead.`); setListening(false); };
    r.onend = () => setListening(false);
    try { r.start(); setListening(true); } catch { setError('Unable to start microphone. Retry or type your request.'); }
  };
  const summary = activeCase ? (kn
    ? `${activeCase.documents.length} ದಾಖಲೆಗಳು. ${activeCase.discrepancies.length} ಸಮಸ್ಯೆಗಳಿಗೆ ಪರಿಶೀಲನೆ ಬೇಕಾಗಿದೆ. ${describeAssessment(activeCase.assessment, true)}`
    : `${activeCase.documents.length} documents. ${activeCase.discrepancies.length} findings require attention. ${describeAssessment(activeCase.assessment)}`) : (kn ? 'ಮೊದಲು ನಿಮ್ಮ ಪ್ರಕರಣವನ್ನು ಆಯ್ಕೆಮಾಡಿ.' : 'Select an authorized case first.');
  const speak = () => {
    if (!window.speechSynthesis) { setError('Text-to-speech is unavailable. Read the summary below.'); return; }
    const locale = kn ? 'kn' : 'en';
    const voice = window.speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(locale));
    if (!voice) { setError(`No ${kn ? 'Kannada' : 'English'} voice is installed. The text summary remains available.`); return; }
    const utterance = new SpeechSynthesisUtterance(summary); utterance.voice = voice;
    utterance.onerror = () => setError('Speech playback failed. Read the summary below.');
    window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance);
  };
  const act = () => {
    const text = transcript.toLowerCase();
    if (/document|upload|ದಾಖಲೆ/.test(text)) navigate('/documents');
    else if (/map|boundary|ನಕ್ಷೆ/.test(text)) navigate('/gis');
    else if (/next|resolve|ಮುಂದೆ/.test(text)) navigate('/resolve');
    else if (/owner|ಮಾಲೀಕ/.test(text)) navigate('/ownership');
    else setError('Supported requests: documents, map, ownership, or next action. Read or listen to the case summary below.');
  };
  const askLyzrVoice = async () => {
    setError('');
    setLyzrLoading(true);
    try {
      const q =
        transcript.trim() ||
        (kn
          ? 'ನನ್ನ ಜಮೀನಿನ ಸ್ಥಿತಿ ಮತ್ತು ಮುಂದಿನ ಕ್ರಮವನ್ನು ಸರಳ ಕನ್ನಡದಲ್ಲಿ ವಿವರಿಸಿ.'
          : 'Explain my parcel readiness, loan blockers, and Form 21 next steps simply.');
      const res = await apiFetch('/lyzr/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          case_id: activeCase?.case_id || 'BHOOMI-DEMO-001',
          query: q,
          persona: 'farmer',
          language: kn ? 'kn' : 'en',
        }),
      });
      if (!res.ok) {
        setError('Unable to reach Lyzr Voice AI right now. The offline summary below remains available.');
        return;
      }
      const data = await res.json();
      setLyzrReply({
        mode: data.mode || 'local_preview',
        workers: Array.isArray(data.routed_workers) ? data.routed_workers : [],
        reply: data.reply || '',
      });
    } catch {
      setError('Unable to reach Lyzr Voice AI right now. Read or listen to the summary below.');
    } finally {
      setLyzrLoading(false);
    }
  };
  const speakText = (text: string) => {
    if (!window.speechSynthesis) {
      setError('Text-to-speech is unavailable. Read the response below.');
      return;
    }
    const utt = new SpeechSynthesisUtterance(text.replace(/[#*`>-]/g, ' ').slice(0, 700));
    utt.lang = kn ? 'kn-IN' : 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utt);
  };
  return <section className="mx-auto max-w-2xl p-6 space-y-5">
    <h1 className="text-2xl font-bold">{kn ? 'ಭೂಮಿ ಧ್ವನಿ ಸಹಾಯ' : 'Bhoomi Voice'}</h1>
    <p>Browser speech support varies. Recognition may send audio to your browser provider. Recordings are not stored by BhoomiAI. This assistant opens pages and reads case counts; it cannot approve or change land records.</p>
    <label className="flex gap-3 p-3"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />I consent to sending speech to my browser’s speech service.</label>
    <button className="min-h-12 rounded-lg bg-emerald-900 px-5 py-3 text-white" disabled={listening || !consent} onClick={start}>{kn ? 'ಮಾತನಾಡಿ' : 'Start speaking'}</button>
    {listening && <button className="min-h-12 p-3" onClick={() => recognition.current?.stop()}>Stop microphone</button>}
    <label className="block">{kn ? 'ನಿಮ್ಮ ಮಾತನ್ನು ಪರಿಶೀಲಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ' : 'Review or type your request'}<textarea className="mt-2 w-full rounded-lg border p-3" value={transcript} onChange={e => setTranscript(e.target.value)} /></label>
    <div className="flex flex-wrap gap-3">
      <button className="min-h-12 rounded-lg border p-3" onClick={act}>Open requested page</button>
      <button className="min-h-12 rounded-lg bg-emerald-700 px-5 py-3 font-bold text-white disabled:opacity-50" disabled={lyzrLoading} onClick={askLyzrVoice}>
        {lyzrLoading ? (kn ? 'ಕೇಳುತ್ತಿದೆ...' : 'Asking Lyzr AI...') : (kn ? 'ಲೈಜರ್ AI ಕೇಳಿ' : 'Ask Lyzr Voice AI')}
      </button>
    </div>
    {error && <p role="alert" className="rounded-lg bg-amber-100 p-4">{error}</p>}
    {lyzrReply && (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-emerald-900">
          <span>{lyzrReply.mode === 'lyzr_live' ? 'LYZR LIVE' : 'Grounded AI'} · {lyzrReply.workers.join(' + ')}</span>
          <button className="underline" onClick={() => speakText(lyzrReply.reply)}>
            {kn ? 'AI ಉತ್ತರ ಕೇಳಿ' : 'Listen to AI reply'}
          </button>
        </div>
        <div className="whitespace-pre-wrap text-sm text-slate-800">{lyzrReply.reply}</div>
      </div>
    )}
    <div className="rounded-xl border bg-white p-5"><p>{summary}</p><button className="min-h-12 p-3 underline" onClick={speak}>{kn ? 'ಸಾರಾಂಶವನ್ನು ಕೇಳಿ' : 'Listen to summary'}</button></div>
  </section>;
};
