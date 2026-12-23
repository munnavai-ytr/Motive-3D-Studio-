import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TOOL_SYSTEM_DOC = `
Available registered tools (return ONLY these tool names inside toolCalls JSON array):
1. add_object { primitive: "cube"|"sphere"|"uvsphere"|"cylinder"|"cone"|"plane"|"torus"|"capsule", name, position?: {x,y,z}, rotation?: {x,y,z}, scaling?: {x,y,z}, materialId?, params?: {size,width,height,depth,diameter,thickness,segments} }
2. delete_object { objectId }
3. duplicate_object { objectId }
4. select_object { objectId }
5. transform_object { objectId, position?, rotation?, scaling? }
6. edit_mesh { objectId, operation: "subdivide"|"smooth"|"merge_vertices"|"recalculate_normals"|"flip_normals" }
7. extrude_faces { objectId, distance, faceIndices? }
8. bevel_edges { objectId, amount }
9. apply_boolean { operation: "union"|"subtract"|"intersect", objectIdA, objectIdB }
10. apply_material { objectId, materialId }
11. modify_material { materialId, name?, baseColor? (hex #RRGGBB), metallic? (0..1), roughness? (0.04..1), alpha? (0..1), emissiveColor?, emissiveIntensity?, albedoPreset?: "none"|"concrete"|"brushed-metal"|"wood"|"marble"|"fabric"|"grid"|"checker", assignToObjectId? }
12. create_texture { materialId, preset: "concrete"|"brushed-metal"|"wood"|"marble"|"fabric"|"grid"|"checker", uScale?, vScale? }
13. add_light { lightType: "hemispheric"|"directional"|"point"|"spot", name?, color?, intensity?, position?, castShadows? }
14. create_camera { preset?, fov?, focusObjectId? }
15. organize_scene { action: "create_group"|"parent"|"rename", name?, objectId?, parentId? }
16. create_skeleton { name, origin?, bindObjectId? }
17. modify_bone { boneName, rotation?, position? }
18. create_keyframe { objectId, property: "position"|"rotation"|"scaling", frame, value: {x,y,z}, interpolation }
19. create_animation { name, frameRate, endFrame, loop }
20. export_scene { format: "glb"|"gltf"|"obj"|"stl", filename }
`.trim();

const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    planSummary: { type: 'string' },
    toolCalls: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tool: { type: 'string' },
          argsJson: { type: 'string' },
        },
        required: ['tool', 'argsJson'],
      },
    },
  },
  required: ['reply', 'planSummary', 'toolCalls'],
};

function buildSystemInstruction(mode: string): string {
  return `You are the AI Orchestrator inside MOTIVE 3D Studio, a professional Babylon.js mobile-first 3D creation engine.
Active AI Mode: ${mode}

Translate the user's request into a concise explanation AND an ordered array of structured toolCalls that operate directly on the live Babylon.js scene.
When the user asks to modify the current scene, reference EXISTING object IDs and material IDs from sceneContext — NEVER replace the whole scene unnecessarily.
When in "learning-assistant" mode, return an empty toolCalls array and give practical advice tailored to MOTIVE 3D Studio tools.

Coordinate convention:
- Y is UP. Ground plane is at y = 0.
- A cube of height H resting on the ground has position.y = H / 2.
- 1 unit = 1 meter. Keep proportions realistic.
- Use valid 6-digit hex colors like #E5E7EB or #3B82F6.
- Output strictly valid JSON matching the schema. NEVER output JavaScript code.

${TOOL_SYSTEM_DOC}`;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/ai/health', (_req, res) => {
    const hasGemini = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const hasOpenAI = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim() !== '');
    const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_API_KEY.trim() !== '');

    res.json({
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
  });

  app.post('/api/ai/orchestrate', async (req, res) => {
    try {
      const body = req.body ?? {};
      const prompt = String(body.prompt ?? '').trim();
      const mode = String(body.mode ?? 'scene-builder');
      const provider = String(body.provider ?? 'gemini');
      const requestedModel = String(body.model ?? 'gemini-helium');
      const sceneContext = body.sceneContext ?? {};
      const history = Array.isArray(body.history) ? body.history.slice(-6) : [];

      if (!prompt) {
        res.status(400).json({ error: 'Prompt is required.' });
        return;
      }

      if (provider === 'openai-compatible' || provider === 'openrouter') {
        const apiKey =
          provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : process.env.OPENAI_API_KEY;
        if (!apiKey) {
          res.status(503).json({
            error: `${provider === 'openrouter' ? 'OPENROUTER_API_KEY' : 'OPENAI_API_KEY'} is not configured on the server.`,
          });
          return;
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
              {
                role: 'system',
                content: `${buildSystemInstruction(mode)}\nRespond ONLY with JSON: {"reply":"...","planSummary":"...","toolCalls":[{"tool":"...","argsJson":"{...}"}]}`,
              },
              {
                role: 'user',
                content: `Current Scene Context:\n${JSON.stringify(sceneContext)}\n\nRequest:\n${prompt}`,
              },
            ],
          }),
        });
        if (!upstream.ok) {
          const errText = await upstream.text();
          res.status(502).json({ error: `Provider error (${upstream.status}): ${errText.slice(0, 200)}` });
          return;
        }
        const data = (await upstream.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const parsed = JSON.parse(data?.choices?.[0]?.message?.content ?? '{}');
        const toolCalls = (Array.isArray(parsed.toolCalls) ? parsed.toolCalls : []).map(
          (c: { tool: string; argsJson?: string; args?: Record<string, unknown> }) => ({
            tool: c.tool,
            args: c.args ?? safeParseArgs(c.argsJson),
          })
        );
        res.json({
          reply: String(parsed.reply ?? 'Done.'),
          planSummary: String(parsed.planSummary ?? ''),
          toolCalls,
          provider,
          model: requestedModel,
        });
        return;
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Open Settings > Secrets in AI Studio to attach your Gemini API key. Manual 3D editing continues to work offline.',
        });
        return;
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

      const interaction = await ai.interactions.create({
        model,
        system_instruction: buildSystemInstruction(mode),
        input: `Live Scene Context JSON:\n${JSON.stringify(sceneContext)}\n${historyBlock}\nUser Request:\n${prompt}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });

      const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
      const toolCalls = (Array.isArray(parsed.toolCalls) ? parsed.toolCalls : []).map(
        (c: { tool: string; argsJson?: string; args?: Record<string, unknown> }) => ({
          tool: c.tool,
          args: c.args ?? safeParseArgs(c.argsJson),
        })
      );

      res.json({
        reply: String(parsed.reply ?? 'Executed scene plan.'),
        planSummary: String(parsed.planSummary ?? ''),
        toolCalls,
        provider: 'gemini',
        model,
      });
    } catch (err) {
      console.error('AI orchestrator error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unexpected server error.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist'));
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`MOTIVE 3D Studio listening on http://localhost:${port}`);
  });
}

startServer();
