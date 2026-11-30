import { useCallback, useEffect, useRef, useState } from 'react';
import { FIELDS, formatDisplayValue } from './data/fields.ts';
import type { FormValues, PrebuiltVoiceId } from './data/fields.ts';
import { FormPanel } from './components/FormPanel.tsx';
import { PrintFormView } from './components/PrintFormView.tsx';
import { VoicePanel } from './components/VoicePanel.tsx';
import type { LiveSessionState, TranscriptMessage } from './components/VoicePanel.tsx';
import { LiveAudioEngine } from './utils/audioEngine.ts';

const MAX_AUTO_RECONNECTS = 3;

function mergeTranscriptChunk(existing: string, incoming: string): string {
  if (!existing) return incoming.trimStart();
  if (!incoming) return existing;
  // Append streamed transcription piece cleanly without doubling spaces
  const needsSpace =
    !/[\s\u0900-\u097F]$/.test(existing) &&
    !/^[\s.,?!।]/.test(incoming) &&
    !/^[\u0900-\u097F]/.test(incoming);
  if (existing.endsWith(' ') && incoming.startsWith(' ')) {
    return existing + incoming.trimStart();
  }
  return needsSpace ? `${existing} ${incoming}` : `${existing}${incoming}`;
}

export default function App() {
  const [sessionState, setSessionState] = useState<LiveSessionState>('IDLE');
  const [selectedVoice, setSelectedVoice] = useState<PrebuiltVoiceId>('Kore');
  const [formValues, setFormValues] = useState<FormValues>({});
  const [currentFieldIndex, setCurrentFieldIndex] = useState<number>(0);
  const [allFieldsFilled, setAllFieldsFilled] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [micAvailable, setMicAvailable] = useState<boolean>(true);
  const [statusText, setStatusText] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const audioEngineRef = useRef<LiveAudioEngine | null>(null);
  const formValuesRef = useRef<FormValues>({});
  const sessionIdRef = useRef<number>(0);
  const shouldKeepAliveRef = useRef<boolean>(false);
  const isDoneRef = useRef<boolean>(false);
  const voiceRef = useRef<PrebuiltVoiceId>('Kore');
  const reconnectAttemptsRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const messageIdRef = useRef<number>(1);
  const activeTranscriptRoleRef = useRef<'agent' | 'user' | null>(null);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const appendStreamedTranscript = useCallback(
    (role: 'agent' | 'user', text: string, forceNewBubble = false) => {
      if (!text) return;
      setMessages((prev) => {
        if (
          !forceNewBubble &&
          activeTranscriptRoleRef.current === role &&
          prev.length > 0 &&
          prev[prev.length - 1].role === role
        ) {
          const updated = [...prev];
          const last = updated[updated.length - 1];
          updated[updated.length - 1] = {
            ...last,
            text: mergeTranscriptChunk(last.text, text),
          };
          return updated;
        }
        activeTranscriptRoleRef.current = role;
        const id = messageIdRef.current++;
        return [...prev, { id, role, text: text.trimStart() }];
      });
    },
    [],
  );

  const closeSocketOnly = useCallback(() => {
    clearReconnectTimer();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
  }, [clearReconnectTimer]);

  const teardownEverything = useCallback(() => {
    shouldKeepAliveRef.current = false;
    closeSocketOnly();
    if (audioEngineRef.current) {
      audioEngineRef.current.dispose();
      audioEngineRef.current = null;
    }
  }, [closeSocketOnly]);

  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      teardownEverything();
    };
  }, [teardownEverything]);

  const updateFieldHighlightFromNextId = useCallback(
    (nextFieldId: string | null, allDone: boolean) => {
      setAllFieldsFilled(allDone);
      if (nextFieldId) {
        const idx = FIELDS.findIndex((f) => f.id === nextFieldId);
        if (idx >= 0) {
          setCurrentFieldIndex(idx);
        }
      }
    },
    [],
  );

  const openWebSocketRef = useRef<
    (sessionId: number, voice: PrebuiltVoiceId, isReconnect: boolean) => void
  >(() => {});

  const openWebSocket = useCallback(
    (sessionId: number, voice: PrebuiltVoiceId, isReconnect: boolean) => {
      if (sessionIdRef.current !== sessionId) return;

      closeSocketOnly();
      setSessionState('CONNECTING');
      if (isReconnect) {
        setStatusText('फिर से जुड़ रहा है...');
      } else {
        setStatusText('जुड़ रहा है...');
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      const scheduleReconnect = () => {
        if (
          sessionIdRef.current !== sessionId ||
          !shouldKeepAliveRef.current ||
          isDoneRef.current
        ) {
          return;
        }
        if (reconnectAttemptsRef.current >= MAX_AUTO_RECONNECTS) {
          shouldKeepAliveRef.current = false;
          setErrorText(
            'कनेक्शन बार-बार टूट गया। कृपया "फिर से शुरू करें" या "फिर से जोड़ें" दबाएँ।',
          );
          setSessionState('ERROR');
          return;
        }
        reconnectAttemptsRef.current += 1;
        setSessionState('CONNECTING');
        setStatusText('कनेक्शन टूट गया, फिर से जुड़ रहा है...');
        audioEngineRef.current?.interruptPlayback();

        reconnectTimerRef.current = window.setTimeout(() => {
          reconnectTimerRef.current = null;
          openWebSocketRef.current(sessionId, voiceRef.current, true);
        }, 1200);
      };

      ws.onopen = () => {
        if (sessionIdRef.current !== sessionId || wsRef.current !== ws) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'init',
            voice,
            filledValues: formValuesRef.current,
            isReconnect,
          }),
        );
      };

      ws.onmessage = (event) => {
        if (sessionIdRef.current !== sessionId || wsRef.current !== ws) return;

        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const msgType = typeof msg.type === 'string' ? msg.type : '';

        if (msgType === 'ready') {
          reconnectAttemptsRef.current = 0;
          setErrorText('');
          const nextFieldId =
            typeof msg.nextFieldId === 'string' ? msg.nextFieldId : null;
          const allDone = Boolean(msg.allDone);
          updateFieldHighlightFromNextId(nextFieldId, allDone);
          setSessionState('THINKING');
          if (!isReconnect) {
            setStatusText('सहायक से जुड़ गया');
          } else {
            setStatusText('फिर से जुड़ गया, आगे बढ़ रहे हैं');
          }
          return;
        }

        if (msgType === 'audio' && typeof msg.data === 'string') {
          audioEngineRef.current?.enqueuePcm24kBase64(msg.data);
          return;
        }

        if (msgType === 'interrupted') {
          audioEngineRef.current?.interruptPlayback();
          activeTranscriptRoleRef.current = null;
          if (!isDoneRef.current) {
            setSessionState('LISTENING');
          }
          return;
        }

        if (msgType === 'inputTranscript' && typeof msg.text === 'string') {
          appendStreamedTranscript('user', msg.text);
          return;
        }

        if (msgType === 'outputTranscript' && typeof msg.text === 'string') {
          appendStreamedTranscript('agent', msg.text);
          return;
        }

        if (msgType === 'thinking') {
          if (!isDoneRef.current) {
            setSessionState('THINKING');
          }
          return;
        }

        if (msgType === 'turnComplete') {
          activeTranscriptRoleRef.current = null;
          return;
        }

        if (msgType === 'fieldSaved') {
          const fieldId = typeof msg.fieldId === 'string' ? msg.fieldId : '';
          const value = typeof msg.value === 'string' ? msg.value : '';
          const nextFieldId =
            typeof msg.nextFieldId === 'string' ? msg.nextFieldId : null;
          const allDone = Boolean(msg.allDone);
          const values =
            msg.values && typeof msg.values === 'object'
              ? (msg.values as FormValues)
              : { ...formValuesRef.current, [fieldId]: value };

          formValuesRef.current = values;
          setFormValues(values);
          updateFieldHighlightFromNextId(nextFieldId, allDone);

          const savedField = FIELDS.find((f) => f.id === fieldId);
          if (savedField) {
            setStatusText(
              `समझा: ${savedField.shortHindi} = ${formatDisplayValue(savedField, value)}`,
            );
          }
          return;
        }

        if (msgType === 'formFinished') {
          isDoneRef.current = true;
          shouldKeepAliveRef.current = false;
          if (msg.values && typeof msg.values === 'object') {
            formValuesRef.current = msg.values as FormValues;
            setFormValues(msg.values as FormValues);
          }
          setAllFieldsFilled(true);
          setStatusText('फॉर्म तैयार है — आप PDF डाउनलोड कर सकते हैं');
          setSessionState('DONE');
          // Stop mic streaming so user isn't recorded after finishing, while letting farewell audio finish
          audioEngineRef.current?.setMuted(true);
          setIsMuted(true);
          return;
        }

        if (msgType === 'sessionClosed') {
          scheduleReconnect();
          return;
        }

        if (msgType === 'error') {
          const code = typeof msg.code === 'string' ? msg.code : '';
          if (code === 'NO_API_KEY') {
            shouldKeepAliveRef.current = false;
            setErrorText('वॉइस सेवा अभी उपलब्ध नहीं है। कृपया बाद में कोशिश करें।');
            setSessionState('ERROR');
          } else {
            scheduleReconnect();
          }
        }
      };

      ws.onerror = () => {
        if (sessionIdRef.current !== sessionId || wsRef.current !== ws) return;
        scheduleReconnect();
      };

      ws.onclose = () => {
        if (sessionIdRef.current !== sessionId || wsRef.current !== ws) return;
        wsRef.current = null;
        scheduleReconnect();
      };
    },
    [appendStreamedTranscript, closeSocketOnly, updateFieldHighlightFromNextId],
  );

  openWebSocketRef.current = openWebSocket;

  const startVoiceSession = useCallback(
    async (voiceToUse: PrebuiltVoiceId, preserveFormValues: boolean) => {
      const nextSession = sessionIdRef.current + 1;
      sessionIdRef.current = nextSession;
      voiceRef.current = voiceToUse;

      teardownEverything();
      isDoneRef.current = false;
      reconnectAttemptsRef.current = 0;
      activeTranscriptRoleRef.current = null;
      setErrorText('');
      setIsMuted(false);

      if (!preserveFormValues) {
        formValuesRef.current = {};
        setFormValues({});
        setCurrentFieldIndex(0);
        setAllFieldsFilled(false);
        setMessages([]);
      }

      const engine = new LiveAudioEngine({
        onMicPcmBase64: (base64) => {
          const ws = wsRef.current;
          if (ws && ws.readyState === WebSocket.OPEN && !isDoneRef.current) {
            ws.send(JSON.stringify({ type: 'audio', data: base64 }));
          }
        },
        onPlaybackActiveChange: (isPlaying) => {
          if (sessionIdRef.current !== nextSession || isDoneRef.current) return;
          setSessionState((prev) => {
            if (prev === 'DONE' || prev === 'IDLE' || prev === 'ERROR') return prev;
            return isPlaying ? 'SPEAKING' : 'LISTENING';
          });
        },
      });
      audioEngineRef.current = engine;

      try {
        await engine.startMic();
        setMicAvailable(true);
      } catch {
        // Still allow playback and typing backup even if mic permission is denied
        setMicAvailable(false);
        setErrorText(
          'माइक की अनुमति नहीं मिली। कृपया ब्राउज़र में माइक की अनुमति दें, या नीचे टाइप करके जवाब दें।',
        );
        try {
          await engine.initPlayback();
        } catch {
          // Audio playback unavailable
        }
      }

      if (sessionIdRef.current !== nextSession) {
        engine.dispose();
        return;
      }

      shouldKeepAliveRef.current = true;
      const isReconnect = preserveFormValues && Object.keys(formValuesRef.current).length > 0;
      openWebSocket(nextSession, voiceToUse, isReconnect);
    },
    [openWebSocket, teardownEverything],
  );

  const handleStart = useCallback(() => {
    void startVoiceSession(voiceRef.current, Object.keys(formValuesRef.current).length > 0 && sessionState === 'ERROR');
  }, [sessionState, startVoiceSession]);

  const handleRestart = useCallback(() => {
    sessionIdRef.current += 1;
    teardownEverything();
    isDoneRef.current = false;
    reconnectAttemptsRef.current = 0;
    activeTranscriptRoleRef.current = null;
    formValuesRef.current = {};
    setFormValues({});
    setCurrentFieldIndex(0);
    setAllFieldsFilled(false);
    setMessages([]);
    setStatusText('');
    setErrorText('');
    setIsMuted(false);
    setMicAvailable(true);
    setSessionState('IDLE');
  }, [teardownEverything]);

  const handleVoiceChange = useCallback(
    (nextVoice: PrebuiltVoiceId) => {
      setSelectedVoice(nextVoice);
      voiceRef.current = nextVoice;
      if (sessionState !== 'IDLE' && sessionState !== 'DONE') {
        void startVoiceSession(nextVoice, true);
      }
    },
    [sessionState, startVoiceSession],
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      audioEngineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleTypedSubmit = useCallback(
    (text: string) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || isDoneRef.current) return;

      // Interrupt any current agent playback just like speaking over it
      audioEngineRef.current?.interruptPlayback();
      appendStreamedTranscript('user', text, true);
      activeTranscriptRoleRef.current = null;
      setSessionState('THINKING');
      ws.send(JSON.stringify({ type: 'text', text }));
    },
    [appendStreamedTranscript],
  );

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const highlightCurrent =
    sessionState !== 'IDLE' &&
    sessionState !== 'DONE' &&
    sessionState !== 'ERROR' &&
    !allFieldsFilled;

  const currentQuestion = allFieldsFilled
    ? 'क्या सब कुछ सही है?'
    : (FIELDS[currentFieldIndex]?.question ?? '');

  return (
    <>
      <div className="print:hidden min-h-screen bg-[#F4F5F7] text-[#111827]">
        <header className="bg-white border-b border-slate-300">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-baseline justify-between gap-4">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1E3A5F] whitespace-nowrap">
              Speak-to-Fill
            </h1>
            <p className="text-base sm:text-lg font-semibold text-slate-700 whitespace-nowrap">
              बोलकर सरकारी फॉर्म भरें
            </p>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <FormPanel
              formValues={formValues}
              currentFieldIndex={currentFieldIndex}
              highlightCurrent={highlightCurrent}
            />

            <VoicePanel
              sessionState={sessionState}
              currentQuestion={currentQuestion}
              selectedVoice={selectedVoice}
              isMuted={isMuted}
              micAvailable={micAvailable}
              statusText={statusText}
              errorText={errorText}
              messages={messages}
              onVoiceChange={handleVoiceChange}
              onStart={handleStart}
              onToggleMute={handleToggleMute}
              onTypedSubmit={handleTypedSubmit}
              onRestart={handleRestart}
              onPrint={handlePrint}
            />
          </div>
        </main>
      </div>

      <PrintFormView formValues={formValues} />
    </>
  );
}
