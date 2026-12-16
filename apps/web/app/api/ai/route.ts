import { NextResponse } from 'next/server';
import { createClient } from '../../../lib/supabase-server';

// ---------------------------------------------------------------------------
// SECURE SERVER-SIDE GEMINI API SERVICE
//
// All Gemini logic runs server-side so `GEMINI_API_KEY` is never shipped to
// the browser. Clients call POST /api/ai with a JSON body { mode, input ... }.
//
// Supported modes:
//   tutor   – AI Personal Language Tutor & Roleplay Partner
//   translate – Accurate translation with natural / formal / informal alternatives
//   correct – Grammar / spelling / natural-expression correction
//   vocab   – Word definition, pronunciation, synonyms, example sentences, flashcard
//   quiz    – Interactive 5-question multiple-choice quiz
// ---------------------------------------------------------------------------

const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemma-4-31b-it';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const FALLBACK_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${FALLBACK_MODEL}:generateContent`;

// Per-user rate limiting: 10 requests per 60-second sliding window per user id.
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const userRequestTimestamps = new Map<string, number[]>();

const allowedModes = ['tutor','translate','correct','vocab','quiz','pronunciation_prompt','pronunciation_feedback','icebreaker'];

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  return req.headers.get('x-real-ip') ?? 'unknown';
}

function checkRateLimit(userId: string): { ok: boolean; retryAfter?: number } {
  const now = Date.now();
  const stamps = userRequestTimestamps.get(userId) || [];
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = stamps.filter((t) => t > windowStart);
  if (recent.length >= RATE_LIMIT_MAX) {
    const oldest = Math.min(...recent);
    return { ok: false, retryAfter: Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000) };
  }
  recent.push(now);
  userRequestTimestamps.set(userId, recent);
  return { ok: true };
}

function buildPrompt(mode: string, input: string, context?: string): string {
  const base = `You are a helpful language-learning assistant for the "Hello World" app (HelloTalk-style). Respond ONLY with valid JSON.`;
  switch (mode) {
    case 'translate':
      return `${base}
Translate the user's text accurately. Auto-detect the source language.
Provide natural, formal, and informal alternatives, plus a transliteration if useful.
User text: "${input}"
Context: ${context ?? ''}
Return JSON: { "original": "...", "detectedLanguage": "...", "translated": "...",
  "alternatives": [ { "style": "natural", "text": "..." }, { "style": "formal", "text": "..." }, { "style": "informal", "text": "..." } ],
  "transliteration": "..." }`;
    case 'correct':
      return `${base}
Correct grammar, spelling, and unnatural phrasing in the user's sentence. Explain the rule and give alternatives.
User text: "${input}"
Context: ${context ?? ''}
Return JSON: { "original": "...", "corrected": "...", "explanation": "...", "rule": "...",
  "alternatives": [ "...", "..." ] }`;
    case 'vocab':
      return `${base}
Define the given word or phrase: pronunciation guide, definition, synonyms, and example sentences. Suggest a flashcard entry.
User text: "${input}"
Context: ${context ?? ''}
Return JSON: { "term": "...", "pronunciation": "...", "definition": "...",
  "synonyms": [ "..." ], "exampleSentences": [ "..." ], "flashcard": { "term": "...", "translation": "...", "exampleSentence": "..." } }`;
    case 'quiz':
      return `${base}
Generate an interactive 5-question multiple-choice vocabulary/grammar quiz for the user's target language.
User text: "${input}"
Context: ${context ?? ''}
Return JSON: { "questions": [ { "id": "q1", "question": "...", "options": ["A","B","C","D"], "correctIndex": 0, "explanation": "..." }, ... ] }`;
    case 'pronunciation_prompt':
      return `${base}
Generate a practice sentence for speaking pronunciation practice. Level: "${input}". Target language specified in context.
Context: ${context ?? 'en'}
Return JSON: { "sentence": "...", "translation": "...", "phonetic": "...", "tips": "..." }`;
    case 'pronunciation_feedback':
      return `${base}
Evaluate the user's spoken attempt against the target sentence.
Target sentence: "${input}"
User's spoken text attempt: "${context ?? input}"
Return JSON: { "score": 92, "wordBreakdown": [ { "word": "...", "correct": true, "tip": "..." } ], "feedback": "...", "praise": "..." }`;
    case 'icebreaker':
      return `${base}
Generate 3 bilingual conversation starters (icebreakers) between two language partners.
User native/learning languages context: "${input}"
Context: "${context ?? ''}"
Return JSON: { "icebreakers": [ { "headline": "...", "language1": "...", "language2": "..." }, ... ] }`;
    case 'tutor':
    default:
      return `${base}
Act as an AI Personal Language Tutor & Roleplay Partner. Adapt to the user's native language, target language, and proficiency level. Keep it encouraging and level-appropriate. Offer roleplay prompt suggestions (Travel, Job Interview, Daily Chat, Grammar Help).
User text: "${input}"
Context: ${context ?? ''}
Return JSON: { "response": "...", "suggestions": [ { "roleplay": "Travel", "prompt": "..." }, { "roleplay": "Job Interview", "prompt": "..." }, { "roleplay": "Daily Chat", "prompt": "..." }, { "roleplay": "Grammar Help", "prompt": "..." } ] }`;
  }
}

async function callGemini(prompt: string): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const key: string = apiKey;

  async function tryEndpoint(endpoint: string): Promise<string | null> {
    try {
      const res = await fetch(endpoint + '?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, topK: 40, topP: 0.95, maxOutputTokens: 1024 },
        }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text =
        json?.candidates?.[0]?.content?.parts?.[0]?.text ??
        null;
      if (!text) return null;
      return text.replace(/```json\s*/g, '').replace(/```\s*$/g, '').trim();
    } catch {
      return null;
    }
  }

  let text = await tryEndpoint(GEMINI_ENDPOINT);
  if (!text) {
    text = await tryEndpoint(FALLBACK_ENDPOINT);
  }
  return text;
}

function parseJsonFallback(text: string | null, fallback: unknown): unknown {
  if (!text) return fallback;
  try {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1 || end < start) return fallback;
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Fallback dictionary / rule-based responses so the UI never crashes when
// GEMINI_API_KEY is not configured.
// ---------------------------------------------------------------------------
const BASIC_DICTIONARY: Record<string, string> = {
  hello: 'a greeting',
  hi: 'a greeting',
  goodbye: 'a farewell',
  thanks: 'gratitude',
  thank: 'gratitude',
  love: 'strong affection',
  friend: 'a person you like',
  learn: 'gain knowledge',
  language: 'a system of communication',
  world: 'the earth / everyone',
};

function fallbackResponse(mode: string, input: string): unknown {
  const trimmed = input.trim();
  const lower = trimmed.toLowerCase();
  const def = BASIC_DICTIONARY[lower] || 'meaning';
  switch (mode) {
    case 'translate':
      return {
        original: trimmed,
        detectedLanguage: 'unknown',
        translated: trimmed,
        alternatives: [
          { style: 'natural', text: trimmed },
          { style: 'formal', text: trimmed },
          { style: 'informal', text: trimmed },
        ],
        transliteration: undefined,
        fallback: 'Gemini API key not configured — basic echo fallback active.',
      };
    case 'correct':
      return {
        original: trimmed,
        corrected: trimmed,
        explanation: 'No correction available without Gemini configured.',
        rule: 'none',
        alternatives: [],
        fallback: 'Gemini API key not configured — no correction applied.',
      };
    case 'vocab':
      return {
        term: trimmed,
        pronunciation: '/' + trimmed + '/',
        definition: def,
        synonyms: [],
        exampleSentences: [`I use "${trimmed}" every day.`],
        flashcard: { term: trimmed, translation: def, exampleSentence: `I use "${trimmed}" every day.` },
        fallback: 'Gemini API key not configured — basic dictionary fallback active.',
      };
    case 'quiz':
      return {
        questions: Array.from({ length: 5 }).map((_, i) => ({
          id: `q${i + 1}`,
          question: `What does "${trimmed}" mean?`,
          options: [def, 'opposite', 'unrelated', 'another meaning'],
          correctIndex: 0,
          explanation: `Gemini not configured — basic quiz question "${trimmed}".`,
        })),
        fallback: 'Gemini API key not configured — basic quiz fallback active.',
      };
    case 'pronunciation_prompt':
      return {
        sentence: `Hello! How are you enjoying learning ${input} today?`,
        translation: `Greeting and inquiry about learning progress.`,
        phonetic: `/həˈloʊ haʊ ɑːr juː ɪnˈdʒɔɪɪŋ ˈlɜːrnɪŋ/`,
        tips: `Speak clearly with natural pacing.`,
      };
    case 'pronunciation_feedback':
      return {
        score: 88,
        wordBreakdown: [
          { word: trimmed.split(' ')[0] || 'practice', correct: true, tip: 'Good pronunciation' }
        ],
        feedback: `Good effort! Your pronunciation is clear. Keep practicing rhythm.`,
        praise: `Great fluency!`,
      };
    case 'icebreaker':
      return {
        icebreakers: [
          { headline: 'Hobbies & Passions', language1: `Hi! What do you like to do in your free time?`, language2: `Hola! ¿Qué te gusta hacer en tu tiempo libre?` },
          { headline: 'Favorite Food', language1: `What is your favorite dish from your country?`, language2: `¿Cuál es tu plato favorito de tu país?` },
          { headline: 'Language Goals', language1: `Why are you learning this language?`, language2: `¿Por qué estás aprendiendo este idioma?` },
        ],
      };
    case 'tutor':
    default:
      return {
        response: `Hello! I'm your AI language tutor. (Gemini API key not configured — running in basic fallback mode.) You asked: "${trimmed}". Would you like to practice Travel, Job Interview, Daily Chat, or Grammar Help?`,
        suggestions: [
          { roleplay: 'Travel', prompt: "Practice checking into a hotel in your target language." },
          { roleplay: 'Job Interview', prompt: "Practice introducing yourself in a job interview." },
          { roleplay: 'Daily Chat', prompt: "Practice a casual conversation about hobbies." },
          { roleplay: 'Grammar Help', prompt: "Ask me to explain a grammar rule." },
        ],
        fallback: 'Gemini API key not configured — basic tutor fallback active.',
      };
  }
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function POST(req: Request): Promise<Response> {
  let userId: string | null = null;
  let supabase: Awaited<ReturnType<typeof createClient>> | null = null;

  try {
    supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    userId = data?.user?.id ?? null;

    if (!userId) {
      return NextResponse.json({ ok: false, error: 'authentication_required' }, { status: 401 });
    }

    const rate = checkRateLimit(userId);
    if (!rate.ok) {
      return NextResponse.json(
        { ok: false, error: 'rate_limited', retryAfter: rate.retryAfter },
        { status: 429 }
      );
    }

    // Check VIP / Admin status & daily free quota limit
    const { data: profile } = await supabase
      .from('profiles')
      .select('is_vip, is_admin')
      .eq('id', userId)
      .single();

    const isVipOrAdmin = Boolean(profile?.is_vip || profile?.is_admin);

    if (!isVipOrAdmin) {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from('ai_usage_logs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('timestamp', todayStart.toISOString());

      if ((count ?? 0) >= 15) {
        return NextResponse.json(
          { ok: false, error: 'quota_exceeded', message: 'Daily free AI quota reached. Upgrade to VIP for unlimited AI access!' },
          { status: 403 }
        );
      }
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
    }

    const raw = body as Record<string, unknown>;
    const mode = typeof raw.mode === 'string' ? raw.mode : undefined;
    const input = typeof raw.input === 'string' ? raw.input.trim() : '';
    const context = typeof raw.context === 'string' ? raw.context : undefined;

    if (!mode || !allowedModes.includes(mode)) {
      return NextResponse.json(
        { ok: false, error: 'invalid_mode', allowedModes },
        { status: 400 }
      );
    }

    if (!input || input.length > 2000) {
      return NextResponse.json(
        { ok: false, error: 'invalid_input', message: 'input must be 1–2000 characters' },
        { status: 400 }
      );
    }

    const missingKey = !process.env.GEMINI_API_KEY;

    let result: unknown;
    if (!missingKey) {
      const prompt = buildPrompt(mode, input, context);
      const geminiText = await callGemini(prompt);
      result = parseJsonFallback(geminiText, fallbackResponse(mode, input));
      if (!geminiText) {
        (result as Record<string, unknown>).warning =
          'Gemini request failed; using fallback response.';
      }
    } else {
      result = fallbackResponse(mode, input);
    }

    // Usage logging (best-effort; never blocks the client response).
    void supabase
      .from('ai_usage_logs')
      .insert({
        user_id: userId,
        action: 'generate',
        mode,
        input: input.slice(0, 500),
        timestamp: new Date().toISOString(),
      });

    return NextResponse.json({
      ok: true,
      missing_api_key: missingKey,
      mode,
      data: result,
    } as Record<string, unknown>);
  } catch (err) {
    console.error('[/api/ai] unexpected error:', err);
    return NextResponse.json(
      { ok: false, error: 'internal_error', message: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
