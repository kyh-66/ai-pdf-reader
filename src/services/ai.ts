import { AppSettings } from '../types';
import {
  normalizeGeminiBaseUrl,
  normalizeModelName,
  buildGenerateUrl,
  buildStreamUrl,
  fetchModels,
  sanitizeUrl,
} from './gemini';

type Role = 'system' | 'user' | 'assistant';
interface ChatMessage_ { role: Role; content: string; }

function activeCfg(settings: AppSettings) {
  const p = settings.providers?.[settings.activeProvider];
  if (!p || !p.apiKey) throw new Error(`请先在设置中配置 ${settings.activeProvider} 的 API Key`);
  return { ...p, ...settings };
}

function isGemini(s: AppSettings): boolean { return s.activeProvider === 'gemini'; }

function buildMessages(s: AppSettings, prompt: string, context?: string): ChatMessage_[] {
  const msgs: ChatMessage_[] = [];
  if (s.systemPrompt) msgs.push({ role: 'system', content: s.systemPrompt });
  if (context) msgs.push({ role: 'user', content: `以下为 PDF 内容：\n\n${context.slice(0, 30000)}` });
  msgs.push({ role: 'user', content: prompt });
  return msgs;
}

// ─── Gemini API ─────────────────────────────────────────
async function geminiChat(s: AppSettings, messages: ChatMessage_[], onChunk?: (text: string) => void): Promise<string> {
  const cfg = activeCfg(s);
  const isStream = !!onChunk;
  const url = isStream ? buildStreamUrl(cfg.apiEndpoint, cfg.model) : buildGenerateUrl(cfg.apiEndpoint, cfg.model);
  const apiKey = cfg.apiKey.trim();

  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey };

  console.debug('[Gemini] request', { method: 'POST', url: sanitizeUrl(url), model: normalizeModelName(cfg.model) });

  const body = {
    contents: messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    generationConfig: { maxOutputTokens: s.maxTokens, temperature: s.temperature },
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90000);

  try {
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.debug('[Gemini] error', { status: response.status, body: errBody.slice(0, 500) });
      if (response.status === 429) throw new Error(`API 频率限制 — ${errBody.slice(0, 200)}`);
      if (response.status === 404) {
        throw new Error(
          `Gemini 接口不存在（404）\n\n最终路径：${sanitizeUrl(url)}\n\n可能原因：\n` +
          `1. 模型名称不存在（当前：${normalizeModelName(cfg.model)}）\n` +
          `2. Base URL 拼接错误\n` +
          `3. 请求仍使用了 OpenAI 路径`
        );
      }
      throw new Error(`Gemini API 错误 ${response.status}: ${errBody.slice(0, 300)}`);
    }
    if (!isStream) {
      const data = await response.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let fullText = '', buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      for (const line of buffer.split('\n').slice(0, -1)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const json = JSON.parse(trimmed);
          const t = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (t) { fullText += t; onChunk!(t); }
        } catch { /* skip */ }
      }
      buffer = buffer.split('\n').pop() || '';
    }
    return fullText;
  } finally { clearTimeout(timeoutId); }
}

// ─── OpenAI-compatible API ──────────────────────────────
async function openaiChat(s: AppSettings, messages: ChatMessage_[], onChunk?: (text: string) => void): Promise<string> {
  const cfg = activeCfg(s);
  const url = `${cfg.apiEndpoint.replace(/\/$/, '')}/chat/completions`;
  const isStream = !!onChunk;
  const body = {
    model: cfg.model, messages,
    max_tokens: s.maxTokens, temperature: s.temperature, stream: isStream,
  };
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body), signal: controller.signal,
    });
    if (!response.ok) {
      const e = await response.text().catch(() => '');
      if (response.status === 429) throw new Error(`API 频率限制 — ${e.slice(0, 200)}`);
      throw new Error(`API 错误 ${response.status}: ${e.slice(0, 300)}`);
    }
    if (!isStream) {
      const data = await response.json();
      return data?.choices?.[0]?.message?.content || '';
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('No response body');
    const decoder = new TextDecoder();
    let fullText = '', buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      for (const line of buffer.split('\n').slice(0, -1)) {
        const t = line.trim();
        if (!t || t === 'data: [DONE]') continue;
        if (!t.startsWith('data: ')) continue;
        try {
          const json = JSON.parse(t.slice(6));
          const delta = json?.choices?.[0]?.delta?.content || '';
          if (delta) { fullText += delta; onChunk!(delta); }
        } catch { /* skip */ }
      }
      buffer = buffer.split('\n').pop() || '';
    }
    return fullText;
  } finally { clearTimeout(timeoutId); }
}

// ─── OCR ────────────────────────────────────────────────
async function geminiOcr(s: AppSettings, imageBase64: string): Promise<string> {
  const cfg = activeCfg(s);
  const url = buildGenerateUrl(cfg.apiEndpoint, cfg.model);
  const body = {
    contents: [{
      parts: [
        { text: '请识别这张图片中的所有文字，包括中文和英文。保留原始段落格式和换行。只输出识别结果，不要额外说明。' },
        { inlineData: { mimeType: 'image/jpeg', data: imageBase64 } },
      ],
    }],
    generationConfig: { maxOutputTokens: 4096, temperature: 0.1 },
  };
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey.trim() },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`OCR 请求失败 ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return (await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

async function openaiOcr(s: AppSettings, imageBase64: string): Promise<string> {
  const cfg = activeCfg(s);
  const url = `${cfg.apiEndpoint.replace(/\/$/, '')}/chat/completions`;
  const body = {
    model: cfg.model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: '请识别这张图片中的所有文字，包括中文和英文。保留原始段落格式。只输出识别结果。' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageBase64}` } },
      ],
    }],
    max_tokens: 4096, temperature: 0.1,
  };
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
    body: JSON.stringify(body), signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`OCR 请求失败 ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return (await res.json())?.choices?.[0]?.message?.content || '';
}

export async function ocrImage(s: AppSettings, imageBase64: string): Promise<string> {
  if (!s.providers?.[s.activeProvider]?.apiKey) throw new Error('请先配置 API Key');
  return isGemini(s) ? geminiOcr(s, imageBase64) : openaiOcr(s, imageBase64);
}

// ─── Public chat API ────────────────────────────────────
function chatImpl(s: AppSettings, msgs: ChatMessage_[], onChunk?: (t: string) => void): Promise<string> {
  return isGemini(s) ? geminiChat(s, msgs, onChunk) : openaiChat(s, msgs, onChunk);
}

export async function chat(s: AppSettings, prompt: string, context?: string, onChunk?: (t: string) => void): Promise<string> {
  if (!s.providers?.[s.activeProvider]?.apiKey) throw new Error('请先设置 API Key');
  const messages = buildMessages(s, prompt, context);
  let lastErr: any;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await chatImpl(s, messages, onChunk); }
    catch (err: any) {
      lastErr = err;
      if ((err.message?.includes('429') || err.message?.includes('频率限制')) && attempt < 2) {
        await new Promise(r => setTimeout(r, Math.pow(2, attempt + 1) * 1000));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function simpleChat(s: AppSettings, system: string, text: string): Promise<string> {
  return chatImpl(s, [{ role: 'system', content: system }, { role: 'user', content: text }]);
}

export async function translate(s: AppSettings, text: string, tgt = '中文'): Promise<string> {
  return simpleChat(s, `Translate to ${tgt}. Only translation:`, text);
}
export async function summarize(s: AppSettings, text: string): Promise<string> {
  return simpleChat(s, '请用中文简洁总结：', text);
}
export async function explain(s: AppSettings, text: string): Promise<string> {
  return simpleChat(s, '请用中文简单解释：', text);
}
export async function generateNotes(s: AppSettings, text: string): Promise<string> {
  return simpleChat(s, 'Extract key points as Chinese bullet points:', text);
}
export async function generateFlashcards(s: AppSettings, text: string): Promise<{ question: string; answer: string }[]> {
  const raw = await simpleChat(s, `Create 5 flashcards. Return ONLY JSON array with "question"(Chinese) and "answer"(Chinese).`, text.slice(0, 15000));
  try { const j = JSON.parse(raw.replace(/```json|```/g, '').trim()); return Array.isArray(j) ? j : []; }
  catch { return [{ question: '解析错误', answer: raw }]; }
}
export async function generateQuiz(s: AppSettings, text: string): Promise<{ question: string; options: string[]; correctAnswer: number; explanation: string }[]> {
  const raw = await simpleChat(s, `Create 3 quiz questions. Return JSON array with "question"(Chinese),"options"[4],"correctAnswer"(0-3),"explanation"(Chinese).`, text.slice(0, 15000));
  try { const j = JSON.parse(raw.replace(/```json|```/g, '').trim()); return Array.isArray(j) ? j : []; }
  catch { return []; }
}
export async function generateInfograph(s: AppSettings, text: string): Promise<string> {
  return simpleChat(s, `Create structured infographic in Chinese markdown:`, text.slice(0, 15000));
}

// ─── Test connection with model discovery ──────────────
export async function testConnection(s: AppSettings): Promise<string> {
  if (!s.activeProvider || !s.providers?.[s.activeProvider]?.apiKey) return '请先在设置中配置 API Key';

  const provider = s.activeProvider;
  const cfg = s.providers[provider];

  if (!isGemini(s)) {
    // Non-Gemini providers: simple chat test
    const start = Date.now();
    try {
      const result = await chat(s, '回复"连接成功"四个字。');
      return `连接成功 (${((Date.now() - start) / 1000).toFixed(1)}s) — ${result.slice(0, 80)}`;
    } catch (err: any) { return `连接失败: ${err.message}`; }
  }

  // Gemini: step-by-step test
  const start = Date.now();
  const baseUrl = normalizeGeminiBaseUrl(cfg.apiEndpoint);
  const apiKey = cfg.apiKey.trim();

  // Step 1: Fetch model list
  try {
    const models = await fetchModels(baseUrl, apiKey);
    if (models.length === 0) return 'API 连通，但无可用的 generateContent 模型';
    const modelNames = models.map(m => m.name).join(', ');
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);

    // Check if configured model exists
    const configuredModel = normalizeModelName(cfg.model);
    const found = models.find(m => m.name === configuredModel);

    if (!found) {
      // Suggest the first available flash model
      const flashModel = models.find(m => m.name.includes('flash'));
      const suggestion = flashModel ? flashModel.name : models[0].name;
      return (
        `模型列表获取成功 (${elapsed}s)，共 ${models.length} 个可用模型\n` +
        `当前模型 "${configuredModel}" 不存在\n` +
        `可用模型：${modelNames}\n` +
        `建议在设置中选择：${suggestion}`
      );
    }

    // Step 2: Test generate content
    const genUrl = buildGenerateUrl(baseUrl, configuredModel);
    const genRes = await fetch(genUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 16 },
      }),
    });
    if (!genRes.ok) {
      const body = await genRes.text().catch(() => '');
      if (genRes.status === 404) {
        return `所选模型 "${configuredModel}" 不存在或不支持 generateContent（404）\n请刷新模型列表后重新选择`;
      }
      return `生成测试失败 (${genRes.status}): ${body.slice(0, 200)}`;
    }
    const genData = await genRes.json();
    const text = genData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const elapsed2 = ((Date.now() - start) / 1000).toFixed(1);
    return `连接成功 (${elapsed2}s) — 模型: ${configuredModel} — 返回: ${text.slice(0, 80)}`;

  } catch (err: any) {
    if (err.message?.includes('404') && err.message?.includes('/models')) {
      return `Gemini Base URL 或请求路径错误（/models 返回 404）\n当前 Base URL: ${baseUrl}\n请在设置中修改为：https://generativelanguage.googleapis.com/v1beta`;
    }
    return `连接失败: ${err.message}`;
  }
}
