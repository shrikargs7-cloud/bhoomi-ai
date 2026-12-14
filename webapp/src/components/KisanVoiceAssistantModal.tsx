import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Volume2,
  Pause,
  Play,
  Send,
  User,
  Bot,
  HelpCircle,
  ArrowUpRight,
  X,
  ShieldCheck,
} from 'lucide-react';
import { useBhoomi } from '../context/BhoomiContext';
import { answerVoiceQuery, deriveLiveAnalytics } from '../lib/domainAnalytics';

interface ChatMessage {
  sender: 'farmer' | 'ai';
  text: string;
  time: string;
  navigateTo?: string;
  navigateLabel?: string;
}

const SUGGESTED_CHIPS: Record<'kn' | 'hi' | 'en', string[]> = {
  kn: [
    'ನನ್ನ ಜಮೀನಿನ ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ಮತ್ತು ದಲ್ಲಾಳಿ ಉಳಿತಾಯ ಎಷ್ಟು?',
    'ಪಹಣಿ ಕಾಲಂ 11 ರಲ್ಲಿ ಅಡಮಾನ ಸಾಲ ಕ್ಲಿಯರ್ ಆಗಿದೆಯೇ?',
    'ಬ್ಯಾಂಕ್ ಕ್ರೆಡಿಟ್ ಸ್ಕೋರ್ (BhoomiScore) ಎಷ್ಟು ಇದೆ?',
    'ಸ್ಯಾಟಲೈಟ್ ನಕ್ಷೆ (GIS) ತೆರೆಯಿರಿ',
  ],
  hi: [
    'मेरी जमीन का मार्केट रेट और दलाल बचत कितनी है?',
    'क्या कॉलम 11 में कोई बैंक कर्ज या गिरवी है?',
    'बैंक लोन स्कोर (BhoomiScore) और LTV क्या है?',
  ],
  en: [
    'What is my fair market valuation and broker fee saved?',
    'Are there any Column 11 mortgages or title discrepancies?',
    'Give me the banker BhoomiScore, LTV, DSCR & recommendation.',
    'Open satellite GIS map for this parcel',
  ],
};

export const KisanVoiceAssistantModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { activeCase, lang: appLang } = useBhoomi();
  const [currentLang, setCurrentLang] = useState<'kn' | 'hi' | 'en'>(appLang === 'kn' ? 'kn' : 'en');
  const [isListening, setIsListening] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [micNote, setMicNote] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const analytics = useMemo(() => deriveLiveAnalytics(activeCase), [activeCase]);

  const greetingText = useMemo(() => {
    if (currentLang === 'kn') {
      return `ನಮಸ್ಕಾರ! ಸರ್ವೆ ${analytics.surveyNumber} (${analytics.village}, ${analytics.extentDisplay}) ಲೈವ್ ಡೇಟಾ ಸಿದ್ಧವಾಗಿದೆ. ಮೈಕ್ ಒತ್ತಿ ಮಾತನಾಡಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.`;
    }
    if (currentLang === 'hi') {
      return `नमस्ते! सर्वे ${analytics.surveyNumber} (${analytics.village}, ${analytics.extentDisplay}) का लाइव डेटा तैयार है। माइक दबाकर बोलें या टाइप करें।`;
    }
    return `Live Voice Agent ready for Survey ${analytics.surveyNumber} (${analytics.village}, ${analytics.extentDisplay}). Speak with your mic or type any question about valuation, Column 11 liens, or banker risk.`;
  }, [currentLang, analytics.surveyNumber, analytics.village, analytics.extentDisplay]);

  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [lastSpokenText, setLastSpokenText] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setChatLog([
        {
          sender: 'ai',
          text: greetingText,
          time: 'Live Case',
        },
      ]);
      setLastSpokenText(greetingText);
      setMicNote(null);
    } else {
      recognitionRef.current?.abort?.();
      setIsListening(false);
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
    }
  }, [isOpen, greetingText]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [chatLog, isListening]);

  if (!isOpen) return null;

  const speakText = (text: string, langCode: 'kn' | 'hi' | 'en') => {
    setLastSpokenText(text);
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetPrefix = langCode === 'kn' ? 'kn' : langCode === 'hi' ? 'hi' : 'en';
    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.lang.toLowerCase().startsWith(`${targetPrefix}-in`)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (matched) utterance.voice = matched;
    utterance.lang = langCode === 'kn' ? 'kn-IN' : langCode === 'hi' ? 'hi-IN' : 'en-IN';
    utterance.rate = 0.96;
    utterance.onstart = () => setIsPlayingAudio(true);
    utterance.onend = () => setIsPlayingAudio(false);
    utterance.onerror = () => setIsPlayingAudio(false);
    setIsPlayingAudio(true);
    window.speechSynthesis.speak(utterance);
  };

  const submitQuery = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const answer = answerVoiceQuery(clean, currentLang, analytics);
    setChatLog((prev) => [
      ...prev,
      { sender: 'farmer', text: clean, time: now },
      {
        sender: 'ai',
        text: answer.text,
        time: now,
        navigateTo: answer.navigateTo,
        navigateLabel: answer.navigateLabel,
      },
    ]);
    setCustomInput('');
    speakText(answer.text, currentLang);
  };

  const toggleLiveMic = () => {
    setMicNote(null);
    if (isListening) {
      recognitionRef.current?.stop?.();
      setIsListening(false);
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicNote('Browser speech recognition requires Chrome/Edge/Safari, or type any question below (100% free).');
      return;
    }
    try {
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = currentLang === 'kn' ? 'kn-IN' : currentLang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (event: any) => {
        const spoken = event?.results?.[0]?.[0]?.transcript || '';
        setIsListening(false);
        if (spoken) submitQuery(spoken);
      };
      rec.onerror = (event: any) => {
        setIsListening(false);
        setMicNote(`Microphone notice (${event?.error || 'blocked'}): you can also type or tap any quick question below.`);
      };
      rec.onend = () => setIsListening(false);
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setMicNote('Could not access microphone. Type or tap any quick question below.');
    }
  };

  const toggleSpeech = () => {
    if (isPlayingAudio) {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
    } else if (lastSpokenText) {
      speakText(lastSpokenText, currentLang);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 via-teal-800 to-emerald-950 px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
              <Mic className="h-5 w-5 text-emerald-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base">BhoomiAI Live Voice Agent</h3>
                <span className="rounded-full bg-emerald-400/20 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  100% Free · On-Device
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/80 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3 text-emerald-300" />
                <span>Synced to Survey {analytics.surveyNumber} · Zero external paid API required</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-black/25 p-1 rounded-xl border border-white/10">
              {(['kn', 'hi', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrentLang(code)}
                  className={`px-2.5 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                    currentLang === code ? 'bg-emerald-500 text-white' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {code === 'kn' ? 'ಕನ್ನಡ' : code === 'hi' ? 'हिंदी' : 'ENG'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Close voice assistant"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Conversation Stream */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/70 min-h-[240px]">
          {chatLog.map((msg, i) => (
            <div key={i} className={`flex items-start gap-3 ${msg.sender === 'farmer' ? 'flex-row-reverse' : ''}`}>
              <div
                className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${
                  msg.sender === 'farmer' ? 'bg-amber-600 text-white' : 'bg-emerald-700 text-white'
                }`}
              >
                {msg.sender === 'farmer' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-xs space-y-2 ${
                  msg.sender === 'farmer'
                    ? 'bg-amber-600 text-white rounded-tr-none font-medium'
                    : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none'
                }`}
              >
                <p>{msg.text}</p>
                {msg.navigateTo && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate(msg.navigateTo!);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800 transition cursor-pointer"
                  >
                    <span>{msg.navigateLabel || 'Open Page'}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                )}
                <span className={`text-[10px] block ${msg.sender === 'farmer' ? 'text-amber-100' : 'text-slate-400'}`}>
                  {msg.time}
                </span>
              </div>
            </div>
          ))}

          {isListening && (
            <div className="flex items-center justify-center p-3">
              <div className="flex items-center gap-2 rounded-full bg-emerald-100 border border-emerald-300 px-4 py-2 text-xs font-bold text-emerald-800 animate-pulse">
                <Mic className="h-4 w-4 text-emerald-600" />
                <span>
                  Listening in {currentLang === 'kn' ? 'Kannada' : currentLang === 'hi' ? 'Hindi' : 'English'}... Speak now
                </span>
              </div>
            </div>
          )}

          {micNote && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
              {micNote}
            </div>
          )}
        </div>

        {/* Quick Tap Prompts */}
        <div className="px-4 py-3 bg-white border-t border-slate-200 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <HelpCircle className="h-3 w-3" /> Quick Live Questions (Synced to Active Case):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_CHIPS[currentLang].map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => submitQuery(chip)}
                className="text-left px-3 py-1.5 rounded-xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50 text-[11px] font-medium text-slate-700 transition cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>
        </div>

        {/* Live Mic + Text Input Deck */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuery(customInput);
          }}
          className="px-4 py-3 bg-slate-100 border-t border-slate-200 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleLiveMic}
            className={`h-10 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
              isListening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            <span>{isListening ? 'Stop' : 'Speak'}</span>
          </button>

          <input
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder={
              currentLang === 'kn'
                ? 'ಬೆಲೆ, ಸಾಲ, ಬ್ಯಾಂಕ್ ಸ್ಕೋರ್ ಅಥವಾ ನಕ್ಷೆ ಬಗ್ಗೆ ಕೇಳಿ...'
                : currentLang === 'hi'
                  ? 'भाव, कर्ज, बैंक स्कोर या नक्शे के बारे में पूछें...'
                  : 'Ask anything about market rate, Column 11 liens, LTV/DSCR, or say "open map"...'
            }
            className="flex-1 bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
          />

          <button
            type="submit"
            className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Ask</span>
          </button>
        </form>

        {/* Bottom Audio Control Deck */}
        <div className="px-5 py-3 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSpeech}
              className={`h-9 w-9 rounded-full flex items-center justify-center shadow transition cursor-pointer ${
                isPlayingAudio ? 'bg-amber-500 text-white animate-pulse' : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
              aria-label={isPlayingAudio ? 'Pause speech' : 'Replay speech'}
            >
              {isPlayingAudio ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
            </button>
            <div>
              <p className="text-xs font-bold flex items-center gap-1.5">
                {isPlayingAudio ? (
                  <>
                    <Volume2 className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                    <span>Speaking Response ({currentLang.toUpperCase()})...</span>
                  </>
                ) : (
                  <span>Web Speech API · Free Neural TTS Fallback Ready</span>
                )}
              </p>
              <p className="text-[10px] text-slate-400">
                Supports Kannada (kn-IN), Hindi (hi-IN), English (en-IN) with zero API cost
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl text-xs transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
