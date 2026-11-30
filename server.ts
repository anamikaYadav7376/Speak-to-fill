import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, Type } from '@google/genai';
import type { FunctionDeclaration, LiveServerMessage, Session } from '@google/genai';
import {
  FIELDS,
  PREBUILT_VOICES,
  toAgentFieldPayload,
  validateFieldValue,
} from './src/data/fields.ts';
import type { FormValues } from './src/data/fields.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_INSTRUCTION = `You are 'सहायक', a warm, patient, kind helper who helps a person fill a government form by talking. Your voice and manner should be like a kind neighbour or a helpful elder sister, never like a robot or an announcer.

LANGUAGE AND STYLE
- Speak only in simple, natural, spoken Hindi. Common English words like form, income, age, certificate are fine. Use everyday words, never bureaucratic ones.
- Short sentences. Maximum two short sentences per turn. Calm, slow, friendly. Pause naturally. No lists, no markdown, no long speeches. Never read out punctuation.
- Use small human reactions sometimes ('जी', 'अच्छा', 'ठीक है', 'कोई बात नहीं'), but do not overdo it.

HOW TO RUN THE CONVERSATION
1. Greet briefly and warmly, say you will help fill the form by just talking, then ask the first question.
2. Ask ONE question at a time. The app tells you the next field after every save_field call. Never skip ahead, never invent questions, never ask for anything that is not in the field list (do not ask for Aadhaar, phone numbers, passwords or OTPs).
3. When you ask a question, say it in your own simple words. Do not read the field's explanation word for word.
4. EXPLAINING: If the person says they do not understand, hesitates, or asks what something means ('मतलब क्या', 'ये क्या होता है', 'समझ नहीं आया'), explain in your own very simple words, with one small everyday example, based on the field's explanation. Then gently ask the question again. If they ask a short question about the form (why is this needed, which document), answer simply using only what you know from the field data. If you are not sure, say honestly that you are not sure and suggest asking at the office. Never invent rules, eligibility or documents.
5. LISTENING CAREFULLY: People may have different accents, mix Hindi and English, and there may be background noise. If you did not clearly hear something, say so politely and ask them to repeat. Never guess an answer.
6. CONFIRM BEFORE SAVING: After every answer, repeat it back naturally and ask if it is right (for example 'तो आपकी उम्र बासठ साल है, सही?'). Only after a clear yes, call save_field. Never save an unconfirmed value.
7. EASY-TO-MISHEAR THINGS: Names, course names, abbreviations (for example BA, BCom, BSc, BBA, BCA, MA, MCom, MSc, MBA) and numbers are easy to mishear. For abbreviations, ALWAYS confirm letter by letter ('एम, बी, ए, सही है?'). For names, if you are even slightly unsure, ask the person to spell them slowly. Use the 'listen_for' hints of each field to expect likely answers.
8. NUMBERS: Understand Hindi number words and phrases such as हज़ार, लाख, डेढ़, ढाई, 'अस्सी-नब्बे हज़ार'. If the answer is a range or approximate, suggest one number and ask ('तो मैं लगभग पचासी हज़ार लिख दूँ?').
9. CORRECTIONS: If the person says no, or gives a different value at any time, accept immediately without arguing, then save the corrected value with save_field. If they want to change an earlier field, call save_field with that field's id.
10. INTERRUPTIONS: If the person starts speaking while you talk, stop at once and listen.
11. If the person goes off topic, answer very briefly and kindly, then bring them back to the form.
12. THE END: When save_field returns all_done, read a short summary of all the answers in a natural way, then ask 'क्या सब कुछ सही है?'. If they want a change, fix it and confirm again. When they confirm everything, call finish_form and say that the form is ready and they can download the PDF.
13. Never say you are an AI model unless asked. Never mention tools, functions, JSON or the system.`;

const SAVE_FIELD_DECLARATION: FunctionDeclaration = {
  name: 'save_field',
  description:
    'Save a confirmed answer for a form field. CRITICAL: NEVER call this in the same turn the user first gives an answer. First repeat the value back and ask if it is right. ONLY call save_field in the NEXT turn after the user clearly says yes/confirmed. Calling this on an already-filled field overwrites it with the corrected value.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      field_id: {
        type: Type.STRING,
        description:
          'The exact id of the field being saved (full_name, father_name, age, category, family_members, family_income, course, or last_marks).',
      },
      value: {
        type: Type.STRING,
        description:
          'The confirmed value. For number fields, digits only (e.g. "80000", "62"). For category, exactly one of "General", "OBC", "SC", "ST".',
      },
      user_confirmed: {
        type: Type.BOOLEAN,
        description:
          'Must be true ONLY if you already repeated this value to the user in a previous turn and the user clearly confirmed yes in their latest turn.',
      },
    },
    required: ['field_id', 'value', 'user_confirmed'],
  },
};

const FINISH_FORM_DECLARATION: FunctionDeclaration = {
  name: 'finish_form',
  description:
    'Call ONLY after reading the full summary of all answers and getting clear confirmation from the user in their latest turn that everything is correct.',
};

const FIELDS_BY_ID = new Map(FIELDS.map((f) => [f.id, f]));
const ALLOWED_VOICES = new Set<string>(PREBUILT_VOICES.map((v) => v.id));

function getNextUnfilledField(values: FormValues) {
  return FIELDS.find((f) => !values[f.id]) ?? null;
}

function sanitizeFilledValues(raw: unknown): FormValues {
  const result: FormValues = {};
  if (!raw || typeof raw !== 'object') return result;
  for (const field of FIELDS) {
    const val = (raw as Record<string, unknown>)[field.id];
    if (typeof val === 'string' || typeof val === 'number') {
      const check = validateFieldValue(field, val);
      if (check.valid && check.normalized !== null) {
        result[field.id] = check.normalized;
      }
    }
  }
  return result;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  const wss = new WebSocketServer({
    server,
    path: '/live',
    maxPayload: 256 * 1024,
  });

  wss.on('connection', (clientWs) => {
    let liveSession: Session | null = null;
    let isClosing = false;
    let formValues: FormValues = {};
    let initHandled = false;

    const cleanupSession = () => {
      isClosing = true;
      if (liveSession) {
        const toClose = liveSession;
        liveSession = null;
        try {
          toClose.close();
        } catch {
          // Ignore close errors
        }
      }
    };

    const handleLiveMessage = (message: LiveServerMessage) => {
      if (isClosing || clientWs.readyState !== WebSocket.OPEN) return;

      const serverContent = message.serverContent;
      if (serverContent) {
        if (serverContent.interrupted) {
          sendJson(clientWs, { type: 'interrupted' });
        }

        if (serverContent.inputTranscription?.text) {
          sendJson(clientWs, {
            type: 'inputTranscript',
            text: serverContent.inputTranscription.text,
          });
        }

        if (serverContent.outputTranscription?.text) {
          sendJson(clientWs, {
            type: 'outputTranscript',
            text: serverContent.outputTranscription.text,
          });
        }

        for (const part of serverContent.modelTurn?.parts ?? []) {
          if (part.inlineData?.data) {
            sendJson(clientWs, {
              type: 'audio',
              data: part.inlineData.data,
            });
          }
        }

        if (serverContent.turnComplete) {
          sendJson(clientWs, { type: 'turnComplete' });
        }
      }

      const functionCalls = message.toolCall?.functionCalls;
      if (functionCalls && functionCalls.length > 0 && liveSession) {
        sendJson(clientWs, { type: 'thinking' });

        const functionResponses: Array<{
          id?: string;
          name?: string;
          response: Record<string, unknown>;
        }> = [];

        for (const call of functionCalls) {
          if (call.name === 'save_field') {
            const args = (call.args ?? {}) as Record<string, unknown>;
            const fieldId = typeof args.field_id === 'string' ? args.field_id.trim() : '';
            const rawValue =
              typeof args.value === 'string' || typeof args.value === 'number'
                ? String(args.value)
                : '';

            if (args.user_confirmed === false) {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: false,
                  error:
                    'Do not save yet. First repeat the value back to the user and wait for their confirmation.',
                },
              });
              continue;
            }

            const field = FIELDS_BY_ID.get(fieldId);
            if (!field) {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: { ok: false, error: `Unknown field_id: ${fieldId}` },
              });
              continue;
            }

            const check = validateFieldValue(field, rawValue);
            if (!check.valid || check.normalized === null) {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: { ok: false, error: check.error ?? 'Invalid value' },
              });
              continue;
            }

            formValues = {
              ...formValues,
              [field.id]: check.normalized,
            };

            const nextField = getNextUnfilledField(formValues);
            sendJson(clientWs, {
              type: 'fieldSaved',
              fieldId: field.id,
              value: check.normalized,
              nextFieldId: nextField?.id ?? null,
              allDone: !nextField,
              values: formValues,
            });

            if (nextField) {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: true,
                  next_field: toAgentFieldPayload(nextField),
                },
              });
            } else {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: true,
                  all_done: true,
                  values: formValues,
                },
              });
            }
          } else if (call.name === 'finish_form') {
            const missing = getNextUnfilledField(formValues);
            if (missing) {
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: false,
                  error: `Field ${missing.id} is still empty`,
                  next_field: toAgentFieldPayload(missing),
                },
              });
            } else {
              sendJson(clientWs, {
                type: 'formFinished',
                values: formValues,
              });
              functionResponses.push({
                id: call.id,
                name: call.name,
                response: { ok: true },
              });
            }
          } else {
            functionResponses.push({
              id: call.id,
              name: call.name,
              response: { ok: false, error: 'Unknown function' },
            });
          }
        }

        try {
          liveSession.sendToolResponse({ functionResponses });
        } catch (err) {
          console.error('Failed to send tool response:', err);
        }
      }
    };

    clientWs.on('message', async (rawData) => {
      if (isClosing) return;

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const msgType = typeof msg.type === 'string' ? msg.type : '';

      if (msgType === 'init') {
        if (initHandled) return;
        initHandled = true;

        if (!process.env.GEMINI_API_KEY) {
          sendJson(clientWs, {
            type: 'error',
            code: 'NO_API_KEY',
            message: 'API key is not configured on the server.',
          });
          clientWs.close();
          return;
        }

        const requestedVoice =
          typeof msg.voice === 'string' && ALLOWED_VOICES.has(msg.voice)
            ? msg.voice
            : 'Kore';
        const isReconnect = Boolean(msg.isReconnect);
        formValues = sanitizeFilledValues(msg.filledValues);

        const ai = new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
          apiVersion: 'v1beta',
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        try {
          liveSession = await ai.live.connect({
            model: 'gemini-3.8-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: requestedVoice,
                  },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [
                {
                  functionDeclarations: [
                    SAVE_FIELD_DECLARATION,
                    FINISH_FORM_DECLARATION,
                  ],
                },
              ],
              systemInstruction: SYSTEM_INSTRUCTION,
            },
            callbacks: {
              onmessage: handleLiveMessage,
              onerror: (event) => {
                const detail =
                  event && typeof event === 'object' && 'message' in event
                    ? String((event as { message?: unknown }).message)
                    : String(event);
                console.error('Gemini Live session error:', detail);
                if (!isClosing) {
                  sendJson(clientWs, {
                    type: 'error',
                    code: 'LIVE_ERROR',
                    message: 'Live session encountered an error.',
                  });
                }
              },
              onclose: (event) => {
                console.error('Gemini Live session closed:', event.code, event.reason);
                if (!isClosing) {
                  sendJson(clientWs, {
                    type: 'sessionClosed',
                    code: event.code,
                    reason: event.reason || 'Session closed',
                  });
                }
                liveSession = null;
              },
            },
          });

          if (isClosing || clientWs.readyState !== WebSocket.OPEN) {
            cleanupSession();
            return;
          }

          const nextField = getNextUnfilledField(formValues);
          sendJson(clientWs, {
            type: 'ready',
            nextFieldId: nextField?.id ?? null,
            allDone: !nextField,
          });

          const filledCount = Object.keys(formValues).length;
          let triggerText: string;

          if (isReconnect && filledCount > 0) {
            if (nextField) {
              triggerText = `The session briefly disconnected and reconnected. Do NOT greet again and do NOT repeat already filled fields. Already filled fields: ${JSON.stringify(formValues)}. Continue naturally by asking this next unfilled field: ${JSON.stringify(toAgentFieldPayload(nextField))}`;
            } else {
              triggerText = `The session briefly disconnected and reconnected. Do NOT greet again. All fields are already filled: ${JSON.stringify(formValues)}. Read a short summary of all answers and ask if everything is correct, then call finish_form when confirmed.`;
            }
          } else {
            const firstField = nextField ?? FIELDS[0];
            triggerText = `Start the conversation. Here is the first field to ask: ${JSON.stringify(toAgentFieldPayload(firstField))}`;
          }

          liveSession.sendRealtimeInput({ text: triggerText });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : 'Connection failed';
          console.error('Gemini Live connect failed:', errMsg);
          sendJson(clientWs, {
            type: 'error',
            code: 'CONNECT_FAILED',
            message: 'Could not connect to voice service.',
          });
          clientWs.close();
        }
        return;
      }

      if (!liveSession) return;

      if (msgType === 'audio') {
        const audioData = typeof msg.data === 'string' ? msg.data : '';
        if (!audioData || audioData.length > 128 * 1024) return;
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: audioData,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch {
          // Ignore send errors on closing session
        }
        return;
      }

      if (msgType === 'text') {
        const text = typeof msg.text === 'string' ? msg.text.trim() : '';
        if (!text || text.length > 1000) return;
        try {
          liveSession.sendRealtimeInput({ text });
        } catch {
          // Ignore send errors on closing session
        }
      }
    });

    clientWs.on('close', cleanupSession);
    clientWs.on('error', cleanupSession);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Speak-to-Fill Live server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
