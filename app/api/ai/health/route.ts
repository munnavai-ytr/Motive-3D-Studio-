import { NextResponse } from 'next/server';

export async function GET() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim() !== '' && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim() !== '');
  const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim() !== '');

  return NextResponse.json({
    ok: true,
    providers: [
      {
        id: 'gemini',
        label: 'Google Gemini (Server)',
        description: 'Uses server-side GEMINI_API_KEY via the Interactions API.',
        models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        configured: hasGemini,
      },
      {
        id: 'openai-compatible',
        label: 'OpenAI-Compatible (Server)',
        description: 'Uses server-side OPENAI_API_KEY & optional OPENAI_BASE_URL.',
        models: ['gpt-4o-mini', 'gpt-4o'],
        configured: hasOpenAI,
      },
      {
        id: 'openrouter',
        label: 'OpenRouter (Server)',
        description: 'Uses server-side OPENROUTER_API_KEY.',
        models: ['google/gemini-2.5-flash', 'anthropic/claude-3.5-sonnet'],
        configured: hasOpenRouter,
      },
    ],
  });
}
