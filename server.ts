import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

type DatasetKey = 'equipes' | 'incidentes' | 'gmg' | 'transformadores';

interface SourceDefinition {
  key: DatasetKey;
  label: string;
  fileName: string;
  relativePath: string;
}

interface SourceManifestItem {
  key: DatasetKey;
  label: string;
  fileName: string;
  exists: boolean;
  size: number;
  mtimeMs: number;
  hash: string;
  updatedIso: string;
}

const SOURCES: SourceDefinition[] = [
  {
    key: 'equipes',
    label: 'Equipes Operação VIVO MT-MS',
    fileName: 'Relação de Equipes Operação VIVO_MT-MS.csv',
    relativePath: 'public/assets/aistudio/Rela__o_de_Equipes_Opera__o_VIVO_MT-MS_ae33e2c7',
  },
  {
    key: 'incidentes',
    label: 'Tel Volumetria 2026',
    fileName: 'Tel_Volumetria_2026.csv',
    relativePath: 'public/assets/aistudio/Tel_Volumetria_2026_2fc2f5b7',
  },
  {
    key: 'gmg',
    label: 'GMGs Estacionário e Móvel - VCO',
    fileName: 'GMGs Estacionario_Movel - VCO.csv',
    relativePath: 'public/assets/aistudio/GMGs_Estacionario_Movel_-_VCO_337307bf',
  },
  {
    key: 'transformadores',
    label: 'Transformadores Spare - VCO',
    fileName: 'Trafos_Spare - VCO.csv',
    relativePath: 'public/assets/aistudio/Trafos_Spare_-_VCO_a9f178cc',
  },
];

const WORKSPACE_ROOT = process.cwd();
const PORT = Number(process.env.PORT) || 3000;

function computeManifest(): Record<DatasetKey, SourceManifestItem> {
  const result = {} as Record<DatasetKey, SourceManifestItem>;

  for (const src of SOURCES) {
    const absPath = path.resolve(WORKSPACE_ROOT, src.relativePath);
    if (!fs.existsSync(absPath)) {
      result[src.key] = {
        key: src.key,
        label: src.label,
        fileName: src.fileName,
        exists: false,
        size: 0,
        mtimeMs: 0,
        hash: 'missing',
        updatedIso: new Date(0).toISOString(),
      };
      continue;
    }

    const stats = fs.statSync(absPath);
    const buffer = fs.readFileSync(absPath);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');

    result[src.key] = {
      key: src.key,
      label: src.label,
      fileName: src.fileName,
      exists: true,
      size: stats.size,
      mtimeMs: stats.mtimeMs,
      hash,
      updatedIso: new Date(stats.mtimeMs).toISOString(),
    };
  }

  return result;
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
  }
  if (ipVersion === 6) {
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function normalizeExternalSheetUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const sheetsMatch = trimmed.match(/https:\/\/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (sheetsMatch && !trimmed.includes('/export') && !trimmed.includes('output=csv')) {
    const gidMatch = trimmed.match(/gid=([0-9]+)/);
    const gidParam = gidMatch ? `&gid=${gidMatch[1]}` : '';
    return `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/export?format=csv${gidParam}`;
  }
  const driveMatch = trimmed.match(/https:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/);
  if (driveMatch) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return trimmed;
}

const GEMINI_MODEL = 'gemini-4-hydrogen';

let cachedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function cleanInputField(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

async function generateFailureAnalysisWithRetry(
  ai: GoogleGenAI,
  prompt: string
): Promise<string> {
  const maxAttempts = 2;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'Você é um engenheiro especialista em Operação e Manutenção de Campo (O&M) de redes móveis, infraestrutura de sites (ERB, NodeB, eNodeB, gNodeB), energia AC/DC, retificadores, bancos de baterias, Grupos Motor-Geradores (GMG/USCA), transformadores de média/baixa tensão, climatização e transmissão (backhaul fibra/rádio). ' +
            'Analise o tipo de equipamento, o alarme e a descrição da falha fornecidos e retorne uma orientação técnica direta, prática e acionável em português do Brasil para a equipe de campo. ' +
            'Inclua medições concretas a verificar em campo (tensão AC/DC, corrente, autonomia, nível de combustível/óleo, temperatura, potência óptica/VSWR, status de disjuntores/USCA), procedimentos passo a passo em ordem lógica de isolamento da falha, ferramentas/EPIs adequados (NR-10, NR-20, NR-35 quando aplicável), critério claro de validação com o NOC/VCO antes do encerramento e indicações objetivas de manutenção preventiva (periodicidade, foco e checklist preventivo) para evitar reincidência do mesmo tipo de falha.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              resumoDiagnostico: {
                type: Type.STRING,
                description:
                  'Síntese técnica objetiva correlacionando equipamento, tipo de falha e alarme (2 a 4 frases).',
              },
              nivelUrgencia: {
                type: Type.STRING,
                enum: ['CRITICO', 'ALTO', 'MODERADO', 'PREVENTIVO'],
                description:
                  'Nível de prioridade de despacho em campo com base no risco de queda/afetação de serviço.',
              },
              causasProvaveis: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Lista de 3 a 5 causas raiz prováveis em ordem decrescente de probabilidade.',
              },
              planoAcaoCampo: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    passo: { type: Type.INTEGER, description: 'Número sequencial do passo (1, 2, 3...).' },
                    acao: { type: Type.STRING, description: 'Procedimento corretivo ou inspeção a executar.' },
                    verificacao: {
                      type: Type.STRING,
                      description: 'Medição ou evidência esperada para validar o passo.',
                    },
                  },
                  required: ['passo', 'acao', 'verificacao'],
                },
                description: 'Plano sequencial de 4 a 6 passos práticos para execução em campo.',
              },
              ferramentasEpis: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Ferramentas, instrumentos de medição, sobressalentes e EPIs recomendados.',
              },
              precaucoesSeguranca: {
                type: Type.STRING,
                description: 'Alerta objetivo de segurança elétrica, mecânica, térmica ou em altura.',
              },
              criterioValidacao: {
                type: Type.STRING,
                description: 'Critério final para confirmação com o NOC/VCO e baixa da ocorrência.',
              },
              manutencaoPreventiva: {
                type: Type.OBJECT,
                properties: {
                  periodicidade: {
                    type: Type.STRING,
                    description: 'Cadência recomendada (ex: Mensal, Bimestral, Trimestral, Semestral).',
                  },
                  focoPreventivo: {
                    type: Type.STRING,
                    description: 'Objetivo principal da rotina preventiva para reduzir reincidência desta falha.',
                  },
                  acoesPreventivas: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Lista de 3 a 5 rotinas concretas de manutenção preventiva em campo.',
                  },
                },
                required: ['periodicidade', 'focoPreventivo', 'acoesPreventivas'],
                description: 'Plano de manutenção preventiva recomendado para evitar reincidência.',
              },
            },
            required: [
              'resumoDiagnostico',
              'nivelUrgencia',
              'causasProvaveis',
              'planoAcaoCampo',
              'ferramentasEpis',
              'precaucoesSeguranca',
              'criterioValidacao',
              'manutencaoPreventiva',
            ],
          },
        },
      });

      const text = (response.text ?? '').trim();
      if (!text) {
        throw new Error('O modelo não retornou conteúdo para a análise solicitada.');
      }
      return text;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET');
      if (attempt < maxAttempts - 1 && isTransient) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  let currentManifest = computeManifest();
  const sseClients = new Set<Response>();

  const broadcastManifestIfChanged = () => {
    try {
      const nextManifest = computeManifest();
      const changedKeys: DatasetKey[] = [];
      for (const src of SOURCES) {
        if (nextManifest[src.key].hash !== currentManifest[src.key].hash) {
          changedKeys.push(src.key);
        }
      }
      if (changedKeys.length > 0) {
        currentManifest = nextManifest;
        const payload = JSON.stringify({
          type: 'sources_changed',
          changedKeys,
          sources: currentManifest,
          timestamp: Date.now(),
        });
        for (const client of sseClients) {
          client.write(`event: manifest\ndata: ${payload}\n\n`);
        }
      }
    } catch (err) {
      console.error('Error checking source files:', err);
    }
  };

  // Watch source directory + fallback interval for atomic saves
  const sourceDir = path.resolve(WORKSPACE_ROOT, 'public/assets/aistudio');
  if (fs.existsSync(sourceDir)) {
    try {
      fs.watch(sourceDir, { persistent: false }, () => {
        setTimeout(broadcastManifestIfChanged, 200);
      });
    } catch (err) {
      console.warn('fs.watch unavailable, relying on polling:', err);
    }
  }
  setInterval(broadcastManifestIfChanged, 4000);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/maps-config', (_req: Request, res: Response) => {
    const apiKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
    res.json({ apiKey });
  });

  app.get('/api/sources/manifest', (_req: Request, res: Response) => {
    currentManifest = computeManifest();
    res.json({ sources: currentManifest, serverTime: new Date().toISOString() });
  });

  app.get('/api/sources/file/:datasetKey', (req: Request, res: Response) => {
    const key = req.params.datasetKey as DatasetKey;
    const def = SOURCES.find((s) => s.key === key);
    if (!def) {
      res.status(404).json({ error: 'Base operacional não encontrada.' });
      return;
    }

    const absPath = path.resolve(WORKSPACE_ROOT, def.relativePath);
    if (!fs.existsSync(absPath)) {
      res.status(404).json({ error: 'Arquivo de origem ausente no servidor.' });
      return;
    }

    const stats = fs.statSync(absPath);
    const buffer = fs.readFileSync(absPath);
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');

    res.json({
      key: def.key,
      label: def.label,
      fileName: def.fileName,
      hash,
      size: stats.size,
      mtimeMs: stats.mtimeMs,
      contentBase64: buffer.toString('base64'),
    });
  });

  app.get('/api/sources/stream', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    currentManifest = computeManifest();
    const initialPayload = JSON.stringify({
      type: 'connected',
      changedKeys: [],
      sources: currentManifest,
      timestamp: Date.now(),
    });
    res.write(`event: manifest\ndata: ${initialPayload}\n\n`);

    sseClients.add(res);

    const heartbeat = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.post('/api/sources/fetch-external', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      if (!rawUrl || rawUrl.length > 500) {
        res.status(400).json({ error: 'Informe uma URL válida com até 500 caracteres.' });
        return;
      }

      const normalizedUrl = normalizeExternalSheetUrl(rawUrl);
      let parsed: URL;
      try {
        parsed = new URL(normalizedUrl);
      } catch {
        res.status(400).json({ error: 'Formato de URL inválido.' });
        return;
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        res.status(400).json({ error: 'Somente protocolos HTTP/HTTPS são suportados.' });
        return;
      }

      if (isPrivateOrBlockedHost(parsed.hostname)) {
        res.status(403).json({ error: 'Host privado ou restrito não permitido.' });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const upstream = await fetch(normalizedUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'VCO-Ops-Cloud-Sync/1.0',
          Accept: 'text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, */*',
        },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(502).json({
          error: `A origem externa retornou status HTTP ${upstream.status}. Verifique se a planilha está publicada como pública/CSV.`,
        });
        return;
      }

      const arrayBuffer = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      if (buffer.byteLength > 100 * 1024 * 1024) {
        res.status(413).json({ error: 'Arquivo externo excede o limite de 100 MB.' });
        return;
      }

      const hash = crypto.createHash('sha256').update(buffer).digest('hex');
      const fileName =
        path.basename(parsed.pathname) && path.basename(parsed.pathname) !== '/'
          ? path.basename(parsed.pathname)
          : 'planilha-externa.csv';

      res.json({
        fileName,
        resolvedUrl: normalizedUrl,
        hash,
        size: buffer.byteLength,
        fetchedAt: new Date().toISOString(),
        contentBase64: buffer.toString('base64'),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao buscar arquivo externo.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/ai/analyze-failure', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Chave da API Gemini não configurada no ambiente do servidor. Verifique GEMINI_API_KEY em Settings > Secrets.',
        });
        return;
      }

      const contextType = cleanInputField(req.body?.contextType, 32) || 'manual';
      const equipmentType = cleanInputField(req.body?.equipmentType, 220);
      const failureType = cleanInputField(req.body?.failureType, 220);
      const alarmType = cleanInputField(req.body?.alarmType, 220);
      const alarmDescription = cleanInputField(req.body?.alarmDescription, 3000);
      const affectation = cleanInputField(req.body?.affectation, 220);
      const severity = cleanInputField(req.body?.severity, 120);
      const siteInfo = cleanInputField(req.body?.siteInfo, 300);
      const fieldNotes = cleanInputField(req.body?.fieldNotes, 1500);

      if (!equipmentType && !failureType && !alarmType && !alarmDescription) {
        res.status(400).json({
          error:
            'Informe pelo menos o tipo de equipamento, tipo de falha, alarme ou descrição da ocorrência para realizar a análise.',
        });
        return;
      }

      const promptLines = [
        `Origem do registro: ${contextType}`,
        siteInfo ? `Localidade / Site: ${siteInfo}` : '',
        equipmentType ? `Tipo de equipamento / site: ${equipmentType}` : '',
        failureType ? `Tipo de falha: ${failureType}` : '',
        alarmType ? `Tipo de alarme / status alarmística: ${alarmType}` : '',
        affectation ? `Tipo de afetação: ${affectation}` : '',
        severity ? `Prioridade / Severidade: ${severity}` : '',
        alarmDescription ? `Descrição / Log do alarme:\n${alarmDescription}` : '',
        fieldNotes ? `Observações adicionais de campo:\n${fieldNotes}` : '',
      ].filter(Boolean);

      const rawJson = await generateFailureAnalysisWithRetry(ai, promptLines.join('\n\n'));
      const parsed = JSON.parse(rawJson);

      res.json({
        analysis: parsed,
        model: GEMINI_MODEL,
        analyzedAt: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar análise por IA.';
      const lower = msg.toLowerCase();
      if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
        res.status(403).json({
          error:
            'Não foi possível autenticar na API Gemini. Verifique a chave configurada em Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error:
            'Limite de requisições da API Gemini atingido temporariamente. Aguarde alguns instantes e tente novamente.',
        });
        return;
      }
      if (lower.includes('not_found') || lower.includes('404')) {
        res.status(502).json({
          error: `Modelo de IA indisponível na API (${msg}).`,
        });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(WORKSPACE_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VCO Ops Cloud server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
