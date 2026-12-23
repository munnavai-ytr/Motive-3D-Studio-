import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { TOOL_SYSTEM_DOC } from '@/lib/ai/toolRegistry';

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

function buildSystemInstruction(mode: string): string {
  return `You are the AI Orchestrator inside MOTIVE 3D Studio, a professional Babylon.js mobile-first 3D creation engine.
Active AI Mode: ${mode}

Your job is to translate the user's request into a concise explanation AND an ordered array of structured toolCalls that operate directly on the live Babylon.js scene.
When the user asks to modify the current scene (e.g., "make the windows larger", "change color to white concrete"), reference the EXISTING object IDs and material IDs from sceneContext — NEVER replace the whole scene unnecessarily.
When in "learning-assistant" mode, return an empty toolCalls array and give clear, practical modeling advice tailored to MOTIVE 3D Studio tools.

Coordinate convention:
- Y is UP. Ground plane is at y = 0.
- A cube of height H resting on the ground has position.y = H / 2.
- 1 unit = 1 meter. Keep proportions realistic and clean.
- Use valid 6-digit hex colors like #E5E7EB or #3B82F6.
- Output strictly valid JSON matching the schema. NEVER output JavaScript code.

${TOOL_SYSTEM_DOC}`;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: {
      type: 'string',
      description: 'Concise, plain-English summary of what you built, edited, or answered.',
    },
    planSummary: {
      type: 'string',
      description: 'One short sentence describing the structured plan.',
    },
    toolCalls: {
      type: 'array',
      description: 'Ordered list of registered MOTIVE 3D tool calls to execute.',
      items: {
        type: 'object',
        properties: {
          tool: { type: 'string' },
          argsJson: {
            type: 'string',
            description: 'JSON-encoded object containing the validated arguments for this tool.',
          },
        },
        required: ['tool', 'argsJson'],
      },
    },
  },
  required: ['reply', 'planSummary', 'toolCalls'],
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body?.prompt ?? '').trim();
    const mode = String(body?.mode ?? 'scene-builder');
    const provider = String(body?.provider ?? 'gemini');
    const requestedModel = String(body?.model ?? 'gemini-helium');
    const sceneContext = body?.sceneContext ?? {};
    const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
    }

    if (provider === 'openai-compatible' || provider === 'openrouter') {
      const apiKey =
        provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY;
      if (!apiKey) {
        return NextResponse.json(
          {
            error: `${provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY'} is not configured on the server. Switch to Google Gemini or configure the server secret.`,
          },
          { status: 503 }
        );
      }
      const endpoint =
        provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : `${process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`;

      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: requestedModel,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: `${buildSystemInstruction(mode)}\nRespond ONLY with JSON object: {"reply":"...","planSummary":"...","toolCalls":[{"tool":"...","argsJson":"{...}"}]}` },
            { role: 'user', content: `Current Scene Context:\n${JSON.stringify(sceneContext)}\n\nRequest:\n${prompt}` },
          ],
        }),
      });
      if (!upstream.ok) {
        const errText = await upstream.text();
        return NextResponse.json({ error: `Provider error (${upstream.status}): ${errText.slice(0, 200)}` }, { status: 502 });
      }
      const data = await upstream.json();
      const rawText = data?.choices?.[0]?.message?.content ?? '{}';
      const parsed = JSON.parse(rawText);
      const toolCalls = (Array.isArray(parsed.toolCalls) ? parsed.toolCalls : []).map(
        (c: { tool: string; argsJson?: string; args?: Record<string, unknown> }) => ({
          tool: c.tool,
          args: c.args ?? safeParseArgs(c.argsJson),
        })
      );
      return NextResponse.json({
        reply: String(parsed.reply ?? 'Done.'),
        planSummary: String(parsed.planSummary ?? ''),
        toolCalls,
        provider,
        model: requestedModel,
      });
    }

    // Default: Google Gemini server-side Interactions API
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Open Settings > Secrets in AI Studio to attach your Gemini API key. Manual 3D editing continues to work fully offline.',
        },
        { status: 503 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const model = ALLOWED_GEMINI_MODELS.has(requestedModel) ? requestedModel : 'gemini-helium';
    const historyBlock =
      history.length > 0
        ? `\nRecent conversation:\n${history
            .map((h: { role: string; content: string }) => `${h.role}: ${String(h.content).slice(0, 240)}`)
            .join('\n')}\n`
        : '';

    const fullInput = `Live Scene Context JSON:\n${JSON.stringify(sceneContext)}\n${historyBlock}\nUser Request:\n${prompt}`;

    const interaction = await ai.interactions.create({
      model,
      system_instruction: buildSystemInstruction(mode),
      input: fullInput,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: RESPONSE_SCHEMA,
      },
    });

    const raw = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(raw);
    const toolCalls = (Array.isArray(parsed.toolCalls) ? parsed.toolCalls : []).map(
      (c: { tool: string; argsJson?: string; args?: Record<string, unknown> }) => ({
        tool: c.tool,
        args: c.args ?? safeParseArgs(c.argsJson),
      })
    );

    return NextResponse.json({
      reply: String(parsed.reply ?? 'Executed scene plan.'),
      planSummary: String(parsed.planSummary ?? ''),
      toolCalls,
      provider: 'gemini',
      model,
    });
  } catch (err) {
    console.error('AI orchestrator error:', err);
    const msg = err instanceof Error ? err.message : 'Unexpected server error.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

function safeParseArgs(raw?: string): Record<string, unknown> {
  if (!raw) return {};
  try {
    const val = JSON.parse(raw);
    return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
