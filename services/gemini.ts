import { readConfig } from '@/lib/config';
import { ApiError, fetchWithRetry } from '@/lib/http';
import { normalizeVector } from '@/lib/domain';

export async function embed(text: string, taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY') {
  const config = await readConfig();
  if (!config.geminiApiKey) throw new ApiError(503, 'Gemini is not configured. Add your API key in Settings.', 'GEMINI_NOT_CONFIGURED');
  const response = await fetchWithRetry('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiApiKey },
    body: JSON.stringify({ model: 'models/gemini-embedding-001', content: { parts: [{ text }] }, taskType, outputDimensionality: 768 }),
  });
  if (!response.ok) throw new ApiError(response.status === 429 ? 429 : 503, 'Gemini embedding request failed. Check API access and quota in Settings.', 'GEMINI_EMBEDDING_FAILED');
  const result = await response.json();
  if (!Array.isArray(result?.embedding?.values)) throw new ApiError(502, 'Gemini returned an invalid embedding.', 'INVALID_AI_RESPONSE');
  return normalizeVector(result.embedding.values);
}
export async function generate(prompt: string) {
  const config = await readConfig();
  if (!config.geminiApiKey) throw new ApiError(503, 'Gemini is not configured.', 'GEMINI_NOT_CONFIGURED');
  const model = encodeURIComponent(config.geminiModel || 'gemini-3.8-flash');
  const response = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': config.geminiApiKey },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 1000 } }),
  }, 2, 30000);
  if (!response.ok) throw new ApiError(response.status === 429 ? 429 : 503, 'Gemini generation failed. Check the configured model, access, and quota.', 'GEMINI_GENERATION_FAILED');
  const payload = await response.json();
  const text = payload.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('');
  if (typeof text !== 'string' || !text.trim()) throw new ApiError(502, 'Gemini did not return a text response.', 'INVALID_AI_RESPONSE');
  return text.trim();
}

export async function generateJson(prompt: string) {
  const config = await readConfig();
  if (!config.geminiApiKey) throw new ApiError(503, 'Gemini is not configured.', 'GEMINI_NOT_CONFIGURED');
  const model = encodeURIComponent(config.geminiModel || 'gemini-3.8-flash');
  const response = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method:'POST',headers:{'content-type':'application/json','x-goog-api-key':config.geminiApiKey},
    body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:1200,responseMimeType:'application/json'}}),
  },2,30000);
  if(!response.ok)throw new ApiError(response.status===429?429:503,'Gemini structured generation failed. Check the configured model, access, and quota.','GEMINI_GENERATION_FAILED');
  const payload=await response.json();
  const text=payload.candidates?.[0]?.content?.parts?.map((part:{text?:string})=>part.text||'').join('');
  if(typeof text!=='string'||!text.trim())throw new ApiError(502,'Gemini did not return structured output.','INVALID_AI_RESPONSE');
  try{return JSON.parse(text);}catch{throw new ApiError(502,'Gemini returned invalid structured output.','INVALID_AI_RESPONSE');}
}
