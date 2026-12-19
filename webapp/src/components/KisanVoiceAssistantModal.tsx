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
    'ನಮ್ಮ ಜಮೀನಿಗೆ ಇವತ್ತಿನ ಮಾರ್ಕೆಟ್ ರೇಟ್ ಮತ್ತೆ ಬ್ರೋಕರ್ ಉಳಿತಾಯ ಎಷ್ಟು?',
    'ಪಹಣಿ ಕಾಲಂ 11 ರಲ್ಲಿ ಬ್ಯಾಂಕ್ ಸಾಲ ಏನಾದ್ರೂ ಬಾಕಿ ಇದೆಯಾ?',
    'ಬ್ಯಾಂಕ್ ಲೋನ್ ಸ್ಕೋರ್ (BhoomiScore) ಎಷ್ಟಿದೆ?',
    'ಸ್ಯಾಟಲೈಟ್ ಮ್ಯಾಪ್ ಓಪನ್ ಮಾಡಿ',
  ],
  hi: [
    'हमारी जमीन का आज का मार्केट भाव और दलाल की बचत कितनी है?',
    'क्या कॉलम 11 में कोई बैंक कर्ज या गिरवी बाकी है?',
    'बैंक लोन स्कोर (BhoomiScore) और कितना लोन मिलेगा?',
    'जमीन का सैटेलाइट नक्शा खोलें',
  ],
  en: [
    'What is my fair market valuation and broker fee saved?',
    'Are there any Column 11 mortgages or title discrepancies?',
    'Give me the banker BhoomiScore, LTV, DSCR & recommendation.',
    'Open satellite GIS map for this parcel',
  ],
};

const BLACKLISTED_VOICES = [
  'bad news',
  'bells',
  'boing',
  'bubbles',
  'cellos',
  'good news',
  'jester',
  'organ',
  'superstar',
  'trinoids',
  'whisper',
  'wobble',
  'zarvox',
  'grandma',
  'grandpa',
  'flo',
  'eddy',
  'reed',
  'sandy',
  'shelley',
  'albert',
  'fred',
  'ralph',
];

const PREFERRED_VOICE_PATTERNS = [
  'google us english',
  'google uk english female',
  'google हिन्दी',
  'google ಕನ್ನಡ',
  'microsoft swara',
  'microsoft madhur',
  'microsoft sapna',
  'microsoft gagan',
  'microsoft aria',
  'microsoft jenny',
  'microsoft neerja',
  'natural',
  'neural',
  'enhanced',
  'premium',
  'ava',
  'zoe',
  'samantha',
  'karen',
  'moira',
  'siri',
  'google',
];

function isBlacklistedVoice(voice: SpeechSynthesisVoice): boolean {
  const lower = voice.name.toLowerCase();
  return BLACKLISTED_VOICES.some((bad) => lower.includes(bad));
}

function scoreAssistantVoice(voice: SpeechSynthesisVoice, targetLang: 'kn' | 'hi' | 'en'): number {
  if (isBlacklistedVoice(voice)) return -1000;
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();

  let score = 0;
  // Always prioritize matching the active spoken script first so Kannada/Hindi text uses native pronunciation
  if (lang.startsWith(`${targetLang}-in`)) score += 450;
  else if (lang.startsWith(targetLang)) score += 400;
  else if (targetLang === 'en' && (lang.startsWith('en-us') || lang.startsWith('en-gb') || lang.startsWith('en-in'))) score += 220;
  else if (targetLang !== 'en' && lang.startsWith('en-in')) score += 60;
  else if (lang.startsWith('en')) score += 20;

  PREFERRED_VOICE_PATTERNS.forEach((pat, idx) => {
    if (name.includes(pat)) {
      score += 90 - idx * 2;
    }
  });

  if (name.includes('lekha') || name.includes('rishi')) {
    score -= 40; // Prefer Google/Microsoft neural Indian voices over older compact ones when available
  }

  if (!voice.localService) score += 30;
  return score;
}

function pickBestAssistantVoice(
  voices: SpeechSynthesisVoice[],
  targetLang: 'kn' | 'hi' | 'en'
): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined;
  const candidates = [...voices].sort(
    (a, b) => scoreAssistantVoice(b, targetLang) - scoreAssistantVoice(a, targetLang)
  );
  return candidates[0];
}

function formatForSpeech(raw: string, langCode: 'kn' | 'hi' | 'en'): string {
  if (langCode === 'kn') {
    return raw
      .replace(/₹\s*/g, '')
      .replace(/%/g, ' ಪರ್ಸೆಂಟ್')
      .replace(/[·—–]/g, ', ')
      .replace(/[()]/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (langCode === 'hi') {
    return raw
      .replace(/₹\s*/g, '')
      .replace(/%/g, ' परसेंट')
      .replace(/[·—–]/g, ', ')
      .replace(/[()]/g, ', ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return raw
    .replace(/₹\s*(\d+(?:\.\d+)?)\s*L\s*\/\s*acre/gi, '$1 lakh rupees per acre')
    .replace(/₹\s*(\d+(?:\.\d+)?)\s*L\b/gi, '$1 lakh rupees')
    .replace(/₹\s*(\d+(?:\.\d+)?)\s*Cr\b/gi, '$1 crore rupees')
    .replace(/₹\s*([\d,]+)/g, '$1 rupees')
    .replace(/\bR1\s*[–-]\s*R16\b/g, 'rules R1 to R16')
    .replace(/\bSy\.?\s*/gi, 'Survey ')
    .replace(/[·—]/g, ', ')
    .replace(/[()]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const KisanVoiceAssistantModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { activeCase, lang: appLang } = useBhoomi();
  const [currentLang, setCurrentLang] = useState<'kn' | 'hi' | 'en'>(appLang === 'kn' ? 'kn' : 'en');
  const [isListening, setIsListening] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [micNote, setMicNote] = useState<string | null>(null);
  const [speechRate, setSpeechRate] = useState<number>(1.16);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('');
  const recognitionRef = useRef<any>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const analytics = useMemo(() => deriveLiveAnalytics(activeCase), [activeCase]);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const syncVoices = () => {
      const list = window.speechSynthesis.getVoices().filter((v) => !isBlacklistedVoice(v));
      setAvailableVoices(list);
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      if (window.speechSynthesis.onvoiceschanged === syncVoices) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    };
  }, []);

  const bestVoice = useMemo(() => {
    if (selectedVoiceURI) {
      const custom = availableVoices.find((v) => v.voiceURI === selectedVoiceURI);
      if (custom) return custom;
    }
    return pickBestAssistantVoice(availableVoices, currentLang);
  }, [availableVoices, currentLang, selectedVoiceURI]);

  const greetingText = useMemo(() => {
    if (!activeCase) {
      if (currentLang === 'kn') {
        return 'ನಮಸ್ಕಾರ! ಮೊದಲು ನಿಮ್ಮ ಕರ್ನಾಟಕ ಭೂ ದಾಖಲೆಗಳನ್ನು (ಪಹಣಿ / RTC, MR, EC) ಅಪ್‌ಲೋಡ್ ಮಾಡಿ. ಆಮೇಲೆ ಮಾರ್ಕೆಟ್ ರೇಟ್, ಸಾಲ ಅಥವಾ ಬ್ಯಾಂಕ್ ಲೋನ್ ಬಗ್ಗೆ ಕೇಳಿ.';
      }
      if (currentLang === 'hi') {
        return 'नमस्ते जी! पहले अपने कर्नाटक जमीन के दस्तावेज (RTC, MR, EC) अपलोड कीजिए। उसके बाद मार्केट भाव, कर्ज या बैंक लोन के बारे में पूछिए।';
      }
      return 'Welcome to BhoomiAI Voice. Please upload your Karnataka land documents in Step 1 first — then ask me about ownership, Column 11 loans, market price, or bank credit risk.';
    }
    if (currentLang === 'kn') {
      return `ನಮಸ್ಕಾರ! ನಿಮ್ಮ ಅಪ್‌ಲೋಡ್ ಮಾಡಿದ ಸರ್ವೆ ${analytics.surveyNumber} (${analytics.village}) ವಿಶ್ಲೇಷಣೆ ಸಿದ್ಧವಾಗಿದೆ. ಮಾರ್ಕೆಟ್ ರೇಟ್, ಪಹಣಿ ಸಾಲ ಅಥವಾ ಬ್ಯಾಂಕ್ ಲೋನ್ ಬಗ್ಗೆ ಕೇಳಿ.`;
    }
    if (currentLang === 'hi') {
      return `नमस्ते जी! आपका अपलोड किया गया सर्वे ${analytics.surveyNumber} (${analytics.village}) तैयार है। मार्केट भाव, कॉलम 11 कर्ज या बैंक लोन के बारे में कुछ भी पूछिए।`;
    }
    return `Your uploaded Survey ${analytics.surveyNumber} in ${analytics.village} is ready. Ask me about title blockers, Column 11 loans, market valuation, or bank credit risk.`;
  }, [activeCase, currentLang, analytics.surveyNumber, analytics.village]);

  const [chatLog, setChatLog] = useState<ChatMessage[]>([]);
  const [lastSpokenText, setLastSpokenText] = useState<string>('');

  const stopAllAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    setIsPlayingAudio(false);
  };

  useEffect(() => {
    if (isOpen) {
      setChatLog([
        {
          sender: 'ai',
          text: greetingText,
          time: activeCase ? 'Uploaded Case' : 'Ready',
        },
      ]);
      setLastSpokenText(greetingText);
      setMicNote(null);
    } else {
      recognitionRef.current?.abort?.();
      setIsListening(false);
      stopAllAudio();
    }
  }, [isOpen, greetingText, activeCase]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [chatLog, isListening]);

  if (!isOpen) return null;

  const speakText = async (text: string, langCode: 'kn' | 'hi' | 'en', rateOverride?: number) => {
    setLastSpokenText(text);
    stopAllAudio();
    const cleaned = formatForSpeech(text, langCode);
    const activeRate = rateOverride ?? speechRate;

    // 1. Try studio-clear Neural TTS first (Edge Neural Voices: Neerja / Sapna Kannada / Swara Hindi)
    try {
      setIsPlayingAudio(true);
      const res = await fetch('/api/neural-tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleaned, lang: langCode, rate: activeRate }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => setIsPlayingAudio(false);
        audio.onerror = () => setIsPlayingAudio(false);
        await audio.play();
        return;
      }
    } catch {
      // Fallback smoothly to browser Web Speech API when neural middleware is unavailable
    }

    if (!('speechSynthesis' in window)) {
      setIsPlayingAudio(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(cleaned);
    const chosenVoice =
      (selectedVoiceURI && availableVoices.find((v) => v.voiceURI === selectedVoiceURI)) ||
      pickBestAssistantVoice(availableVoices.length ? availableVoices : window.speechSynthesis.getVoices(), langCode);

    if (chosenVoice) {
      utterance.voice = chosenVoice;
      utterance.lang = chosenVoice.lang;
    } else {
      utterance.lang = langCode === 'kn' ? 'kn-IN' : langCode === 'hi' ? 'hi-IN' : 'en-US';
    }
    utterance.rate = activeRate;
    utterance.pitch = 1.02;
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
    const answer = !activeCase
      ? {
          text: greetingText,
          navigateTo: undefined,
          navigateLabel: undefined,
        }
      : answerVoiceQuery(clean, currentLang, analytics);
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
    void speakText(answer.text, currentLang);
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

  const sortedVoicesForPicker = [...availableVoices]
    .sort((a, b) => scoreAssistantVoice(b, currentLang) - scoreAssistantVoice(a, currentLang))
    .slice(0, 18);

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
                <h3 className="font-bold text-base">BhoomiAI Crisp Voice Assistant</h3>
                <span className="rounded-full bg-emerald-400/20 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                  Fast Assistant Mode
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/80 flex items-center gap-1">
                <ShieldCheck className="h-3 w-3 text-emerald-300" />
                <span>Synced to Survey {analytics.surveyNumber} · Instant on-device voice</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-black/25 p-1 rounded-xl border border-white/10">
              {(['kn', 'hi', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setCurrentLang(code);
                    setSelectedVoiceURI('');
                  }}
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

        {/* Bottom Audio Control Deck with Alexa Speed Presets & Voice Picker */}
        <div className="px-5 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSpeech}
              className={`h-9 w-9 rounded-full flex items-center justify-center shadow transition cursor-pointer shrink-0 ${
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
                    <span>Speaking ({speechRate}x)...</span>
                  </>
                ) : (
                  <span>Voice: {bestVoice?.name || 'System Assistant'}</span>
                )}
              </p>
              <div className="flex items-center gap-1.5 mt-1">
                {[
                  { label: '1.0x', rate: 1.0 },
                  { label: '1.16x Alexa', rate: 1.16 },
                  { label: '1.3x Fast', rate: 1.3 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setSpeechRate(opt.rate);
                      if (lastSpokenText) speakText(lastSpokenText, currentLang, opt.rate);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                      speechRate === opt.rate
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sortedVoicesForPicker.length > 0 && (
              <select
                value={selectedVoiceURI || bestVoice?.voiceURI || ''}
                onChange={(e) => {
                  setSelectedVoiceURI(e.target.value);
                }}
                aria-label="Select voice"
                className="max-w-[160px] rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-[11px] text-slate-200 focus:outline-none"
              >
                {sortedVoicesForPicker.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            )}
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
    </div>
  );
};
