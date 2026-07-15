/**
 * Gemini API URL utilities.
 */

export const DEFAULT_GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Normalize a user-provided Gemini base URL.
 * - Strips trailing slash
 * - Strips /models suffix if present (we add our own)
 * - Strips double /v1beta/v1beta
 * - Rejects aistudio.google.com URLs (that's the Key management page, not the API)
 */
export function normalizeGeminiBaseUrl(input?: string): string {
  let v = (input || DEFAULT_GEMINI_BASE).trim().replace(/\/+$/, '');

  if (/aistudio\.google\.com/i.test(v)) {
    throw new Error('这是 API Key 管理网页，不是 Gemini API 地址');
  }

  // Remove duplicate /v1beta
  v = v.replace(/\/v1beta\/(v1beta\/?)?$/i, '/v1beta');

  return v;
}

/**
 * Normalize model name: strip leading "models/" if present.
 */
export function normalizeModelName(model?: string): string {
  return (model || '').trim().replace(/^models\//, '');
}

/**
 * Build the URL for listing models.
 */
export function buildModelsUrl(baseUrl?: string): string {
  return `${normalizeGeminiBaseUrl(baseUrl)}/models`;
}

/**
 * Build the URL for the generateContent endpoint.
 * Important: uses colon syntax (`modelName:generateContent`) — no encode for the colon.
 */
export function buildGenerateUrl(baseUrl: string | undefined, model: string | undefined): string {
  const b = normalizeGeminiBaseUrl(baseUrl);
  const m = normalizeModelName(model);
  if (!m) throw new Error('尚未选择 Gemini 模型');
  // Only encode the model name portion, NOT the colon-action suffix
  return `${b}/models/${encodeURIComponent(m)}:generateContent`;
}

/**
 * Build the URL for the streamGenerateContent endpoint.
 */
export function buildStreamUrl(baseUrl: string | undefined, model: string | undefined): string {
  const b = normalizeGeminiBaseUrl(baseUrl);
  const m = normalizeModelName(model);
  if (!m) throw new Error('尚未选择 Gemini 模型');
  return `${b}/models/${encodeURIComponent(m)}:streamGenerateContent`;
}

/**
 * Fetch the list of available models from the Gemini API.
 * Returns models where supportedGenerationMethods includes "generateContent".
 */
export async function fetchModels(baseUrl: string, apiKey: string): Promise<{ name: string; displayName: string }[]> {
  const url = buildModelsUrl(baseUrl);
  const res = await fetch(url, {
    headers: { 'x-goog-api-key': apiKey.trim() },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`获取模型列表失败 (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  const models: any[] = data?.models || [];
  return models
    .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m: any) => ({
      name: normalizeModelName(m.name),
      displayName: m.displayName || normalizeModelName(m.name),
    }));
}

/**
 * Generate a safe debug string from a URL (masks API key).
 */
export function sanitizeUrl(url: string): string {
  return url.replace(/([?&]key=)[^&]+/, '$1***');
}
