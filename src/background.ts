// Open main app when action icon clicked
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

// Handle AI requests from content script (web page reading mode)
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'AI_ACTION') {
    handleAiAction(msg.action, msg.text)
      .then(result => sendResponse({ result }))
      .catch(err => sendResponse({ error: err.message }));
    return true;
  }
});

async function handleAiAction(action: string, text: string): Promise<string> {
  const data = await chrome.storage.sync.get('appSettings');
  const settings = (data as any).appSettings;
  if (!settings?.activeProvider || !settings?.providers?.[settings.activeProvider]?.apiKey) {
    throw new Error('请先在扩展中配置 API Key');
  }

  const isGemini = settings.activeProvider === 'gemini';
  const cfg = settings.providers[settings.activeProvider];

  const prompts: Record<string, string> = {
    translate: `Translate the following text to Chinese. Return ONLY the translation:\n\n${text}`,
    summarize: `Please summarize the following text concisely in Chinese:\n\n${text}`,
    explain: `Please explain the following text in simple terms in Chinese:\n\n${text}`,
    ask: text,
  };
  const prompt = prompts[action] || text;

  if (isGemini) {
    // Use Gemini API directly in the service worker
    const { normalizeGeminiBaseUrl, normalizeModelName, buildGenerateUrl, sanitizeUrl } = await import(chrome.runtime.getURL('assets/gemini.js'));
    // Actually, we can't easily import ES modules in service worker. Use direct URL construction.
    const endpoint = normalizeGeminiBaseUrl ? 'placeholder' : 'placeholder';
    // Fallback to direct fetch
    const baseUrl = (cfg.apiEndpoint || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
    // Remove double v1beta
    const cleanBase = baseUrl.replace(/\/v1beta(\/v1beta)?/, '/v1beta');
    const model = (cfg.model || '').trim().replace(/^models\//, '');
    const url = `${cleanBase}/models/${encodeURIComponent(model)}:generateContent`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.apiKey.trim() },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 4096, temperature: settings.temperature || 0.3 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const d = await res.json();
    return d?.candidates?.[0]?.content?.parts?.[0]?.text || '(empty)';
  } else {
    const url = `${cfg.apiEndpoint.replace(/\/$/, '')}/chat/completions`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 4096,
        temperature: settings.temperature || 0.3,
      }),
    });
    if (!res.ok) throw new Error(`API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const d = await res.json();
    return d?.choices?.[0]?.message?.content || '(empty)';
  }
}
