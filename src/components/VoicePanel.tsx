import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  Printer,
  RotateCcw,
  Send,
  Volume2,
} from 'lucide-react';
import { PREBUILT_VOICES } from '../data/fields.ts';
import type { PrebuiltVoiceId } from '../data/fields.ts';

export type LiveSessionState =
  | 'IDLE'
  | 'CONNECTING'
  | 'LISTENING'
  | 'SPEAKING'
  | 'THINKING'
  | 'DONE'
  | 'ERROR';

export interface TranscriptMessage {
  id: number;
  role: 'agent' | 'user';
  text: string;
}

interface VoicePanelProps {
  sessionState: LiveSessionState;
  currentQuestion: string;
  selectedVoice: PrebuiltVoiceId;
  isMuted: boolean;
  micAvailable: boolean;
  statusText: string;
  errorText: string;
  messages: TranscriptMessage[];
  onVoiceChange: (voice: PrebuiltVoiceId) => void;
  onStart: () => void;
  onToggleMute: () => void;
  onTypedSubmit: (text: string) => void;
  onRestart: () => void;
  onPrint: () => void;
}

export function VoicePanel({
  sessionState,
  currentQuestion,
  selectedVoice,
  isMuted,
  micAvailable,
  statusText,
  errorText,
  messages,
  onVoiceChange,
  onStart,
  onToggleMute,
  onTypedSubmit,
  onRestart,
  onPrint,
}: VoicePanelProps) {
  const [typedInput, setTypedInput] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const isActive =
    sessionState === 'CONNECTING' ||
    sessionState === 'LISTENING' ||
    sessionState === 'SPEAKING' ||
    sessionState === 'THINKING';

  const canType =
    sessionState === 'LISTENING' ||
    sessionState === 'SPEAKING' ||
    sessionState === 'THINKING';

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = typedInput.trim();
    if (!cleaned || !canType) return;
    setTypedInput('');
    onTypedSubmit(cleaned);
  };

  return (
    <section
      aria-label="बातचीत और नियंत्रण"
      className="bg-white border border-slate-300 rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
    >
      {/* Voice picker row */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <label
          htmlFor="voice-select"
          className="text-base font-semibold text-slate-700 whitespace-nowrap"
        >
          आवाज़ चुनें
        </label>
        <select
          id="voice-select"
          value={selectedVoice}
          onChange={(e) => onVoiceChange(e.target.value as PrebuiltVoiceId)}
          className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base font-semibold text-[#111827] focus:outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/25 cursor-pointer"
        >
          {PREBUILT_VOICES.map((voice) => (
            <option key={voice.id} value={voice.id}>
              {voice.label}
            </option>
          ))}
        </select>
      </div>

      {/* Primary Voice Control Area */}
      <div className="flex flex-col items-center text-center gap-5 py-2">
        {sessionState === 'IDLE' ? (
          <div className="w-full flex flex-col items-center gap-4 py-6">
            <p className="text-2xl font-bold text-[#111827] leading-snug max-w-md">
              बोलकर अपना फॉर्म भरें
            </p>
            <button
              type="button"
              onClick={onStart}
              className="w-full max-w-xs min-h-[64px] px-8 py-4 rounded-2xl bg-[#1E3A5F] hover:bg-[#162C49] active:scale-[0.98] text-white text-2xl font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E3A5F]/40 whitespace-nowrap"
            >
              शुरू करें
            </button>
            <p className="text-base text-slate-600 max-w-md leading-relaxed">
              बेहतर आवाज़ के लिए earphones लगाइए और शांत जगह पर बैठिए।
            </p>
          </div>
        ) : sessionState === 'DONE' ? (
          <div className="w-full flex flex-col items-center gap-4 py-4">
            <p className="text-2xl font-bold text-[#15803D] leading-snug">
              आपका फॉर्म तैयार है
            </p>
            <button
              type="button"
              onClick={onPrint}
              className="w-full max-w-sm min-h-[64px] px-8 py-4 rounded-2xl bg-[#15803D] hover:bg-[#166534] active:scale-[0.98] text-white text-2xl font-bold inline-flex items-center justify-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#15803D]/40 whitespace-nowrap"
            >
              <Printer className="w-7 h-7 shrink-0" aria-hidden="true" />
              <span>PDF डाउनलोड करें</span>
            </button>
          </div>
        ) : sessionState === 'ERROR' ? (
          <div className="w-full flex flex-col items-center gap-4 py-4">
            <p className="text-2xl font-bold text-red-700 leading-snug">
              कनेक्शन रुक गया है
            </p>
            <button
              type="button"
              onClick={onStart}
              className="w-full max-w-xs min-h-[56px] px-6 py-3.5 rounded-2xl bg-[#1E3A5F] hover:bg-[#162C49] text-white text-xl font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              फिर से जोड़ें
            </button>
          </div>
        ) : (
          <>
            {currentQuestion && (
              <p className="text-2xl sm:text-[26px] font-bold text-[#111827] leading-snug max-w-lg">
                {currentQuestion}
              </p>
            )}

            {/* Large round 3-state indicator */}
            <div className="relative flex flex-col items-center justify-center my-1">
              {sessionState === 'LISTENING' && !isMuted && micAvailable && (
                <span
                  aria-hidden="true"
                  className="mic-listening-ring absolute w-40 h-40 sm:w-44 sm:h-44 rounded-full bg-emerald-600/30 pointer-events-none"
                />
              )}

              <div
                role="status"
                aria-live="polite"
                className={`relative z-10 w-40 h-40 sm:w-44 sm:h-44 rounded-full flex flex-col items-center justify-center gap-2 px-4 text-center font-bold transition-colors ${
                  sessionState === 'SPEAKING'
                    ? 'bg-[#1E3A5F] text-white'
                    : sessionState === 'THINKING' || sessionState === 'CONNECTING'
                      ? 'bg-[#FACC15] text-[#111827]'
                      : isMuted || !micAvailable
                        ? 'bg-slate-200 border-4 border-slate-500 text-slate-800'
                        : 'bg-[#15803D] text-white'
                }`}
              >
                {sessionState === 'SPEAKING' ? (
                  <>
                    <Volume2 className="w-11 h-11 shrink-0" aria-hidden="true" />
                    <span className="text-xl leading-tight">बोल रहा हूँ</span>
                  </>
                ) : sessionState === 'THINKING' || sessionState === 'CONNECTING' ? (
                  <>
                    <Loader2 className="w-11 h-11 shrink-0 animate-spin" aria-hidden="true" />
                    <span className="text-xl leading-tight">समझ रहा हूँ</span>
                  </>
                ) : isMuted || !micAvailable ? (
                  <>
                    <MicOff className="w-11 h-11 shrink-0" aria-hidden="true" />
                    <span className="text-xl leading-tight">माइक बंद है</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-11 h-11 shrink-0" aria-hidden="true" />
                    <span className="text-xl leading-tight">सुन रहा हूँ</span>
                  </>
                )}
              </div>
            </div>

            {/* Mute & Restart controls */}
            {isActive && (
              <div className="flex flex-wrap items-center justify-center gap-3 w-full">
                <button
                  type="button"
                  onClick={onToggleMute}
                  disabled={!micAvailable}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl border text-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${
                    isMuted
                      ? 'border-red-600 bg-red-50 text-red-800 hover:bg-red-100'
                      : 'border-slate-300 bg-white text-[#111827] hover:bg-slate-100'
                  }`}
                >
                  {isMuted ? (
                    <>
                      <MicOff className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>माइक चालू करें</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-5 h-5 shrink-0" aria-hidden="true" />
                      <span>म्यूट करें</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onRestart}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[#111827] text-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>फिर से शुरू करें</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Clear Hindi error message banner */}
      {errorText && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-lg font-semibold text-red-900"
        >
          {errorText}
        </div>
      )}

      {/* Status strip showing last saved value */}
      <div
        aria-live="polite"
        className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-lg font-semibold text-[#111827] min-h-[52px] flex items-center"
      >
        {statusText || 'स्थिति: शुरू करने के लिए तैयार'}
      </div>

      {/* Live transcript of both sides */}
      <div
        aria-label="बातचीत"
        className="border border-slate-200 rounded-xl bg-[#FAFAFB] p-4 h-64 sm:h-72 overflow-y-auto flex flex-col gap-3"
      >
        {messages.length === 0 ? (
          <p className="text-base text-slate-500 my-auto text-center">
            बातचीत यहाँ दिखाई देगी।
          </p>
        ) : (
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col max-w-[90%] ${
                  msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'
                }`}
              >
                <span className="text-sm font-semibold text-slate-600 mb-1">
                  {msg.role === 'agent' ? 'सहायक' : 'आप'}
                </span>
                <div
                  className={`rounded-2xl px-4 py-2.5 text-lg leading-snug break-words ${
                    msg.role === 'agent'
                      ? 'bg-white border border-slate-300 text-[#111827]'
                      : 'bg-[#1E3A5F] text-white'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </>
        )}
      </div>

      {/* Backup typing input */}
      <form onSubmit={handleFormSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <label htmlFor="typed-answer" className="sr-only">
          टाइप करके जवाब दें
        </label>
        <input
          id="typed-answer"
          type="text"
          value={typedInput}
          onChange={(e) => setTypedInput(e.target.value)}
          disabled={!canType}
          placeholder="टाइप करके जवाब दें"
          className="flex-1 min-h-[52px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-lg text-[#111827] placeholder:text-slate-500 focus:outline-none focus:border-[#1E3A5F] focus:ring-2 focus:ring-[#1E3A5F]/25 disabled:bg-slate-100 disabled:text-slate-500"
        />
        <button
          type="submit"
          disabled={!canType || !typedInput.trim()}
          className="min-h-[52px] px-5 py-2.5 rounded-xl bg-[#1E3A5F] hover:bg-[#162C49] disabled:bg-slate-300 disabled:text-slate-600 text-white text-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
        >
          <Send className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>भेजें</span>
        </button>
      </form>

      {/* Restart button when DONE or ERROR */}
      {(sessionState === 'DONE' || sessionState === 'ERROR') && (
        <div className="pt-2 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onRestart}
            className="min-h-[48px] px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-[#111827] text-lg font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>फिर से शुरू करें</span>
          </button>
        </div>
      )}
    </section>
  );
}
