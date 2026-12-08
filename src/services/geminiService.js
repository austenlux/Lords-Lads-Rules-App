/**
 * Gemini API service — cloud-based LLM for the voice assistant.
 *
 * Makes direct API calls to Google's Gemini generative language endpoint.
 * Used as the primary LLM when online; the on-device model is the offline fallback.
 */

import { Platform } from 'react-native';
import { GEMINI_API_KEY_ANDROID, GEMINI_API_KEY_IOS, ANDROID_CERT_SHA1 } from '../buildInfo';

const GEMINI_API_KEY = Platform.OS === 'ios' ? GEMINI_API_KEY_IOS : GEMINI_API_KEY_ANDROID;

export const GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * After a network-level failure (no HTTP response, or timeout), skip cloud calls for
 * this long and go straight to the on-device model, so offline users don't wait for
 * the full request timeout on every question.
 */
export const OFFLINE_BACKOFF_MS = 30_000;

const callTimestamps = [];
let sessionCallCount = 0;
let lastRateLimitTs = null;
let lastNetworkFailureTs = null;

/**
 * @returns {boolean} True if a cloud request recently failed at the network level.
 * Cleared by the next request that gets any HTTP response.
 */
export function isCloudLikelyOffline(now = Date.now()) {
  return lastNetworkFailureTs !== null && now - lastNetworkFailureTs < OFFLINE_BACKOFF_MS;
}

/**
 * @returns {boolean} Whether a Gemini API key is configured.
 */
export function isGeminiConfigured() {
  return typeof GEMINI_API_KEY === 'string' && GEMINI_API_KEY.length > 0;
}

/**
 * Returns local usage stats for the current session.
 * Gemini free tier does not expose remaining quota via headers,
 * so we track call timestamps locally for debugging.
 */
export function getGeminiUsageStats() {
  const now = Date.now();
  const oneMinAgo = now - 60_000;
  return {
    callsThisSession: sessionCallCount,
    callsLastMinute: callTimestamps.filter(ts => ts > oneMinAgo).length,
    lastRateLimitAt: lastRateLimitTs ? new Date(lastRateLimitTs).toLocaleString() : null,
  };
}

/**
 * Call the Gemini API with a combined prompt (system + context + question).
 *
 * @param {string} prompt  Fully assembled prompt text (system prompt + context + question).
 * @returns {Promise<string>} The model's text response.
 * @throws {Error} On network failure, timeout, rate limit, or empty response.
 */
export async function askGemini(prompt) {
  if (!isGeminiConfigured()) {
    throw new Error('Gemini API key not configured');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  sessionCallCount += 1;
  callTimestamps.push(Date.now());
  // Prune entries older than 60s — that's all getGeminiUsageStats() uses.
  const oneMinAgo = Date.now() - 60_000;
  while (callTimestamps.length > 0 && callTimestamps[0] < oneMinAgo) {
    callTimestamps.shift();
  }

  let gotResponse = false;
  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': GEMINI_API_KEY,
        ...(Platform.OS === 'ios'
          ? { 'X-Ios-Bundle-Identifier': 'com.lux.lnlrules' }
          : { 'X-Android-Package': 'com.lux.lnlrules', 'X-Android-Cert': ANDROID_CERT_SHA1 }),
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{
          parts: [{ text: prompt }],
        }],
        generationConfig: {
          temperature: 0.3,
        },
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
        ],
      }),
    });

    gotResponse = true;
    lastNetworkFailureTs = null;

    if (response.status === 429) {
      lastRateLimitTs = Date.now();
      throw new Error('Rate limit exceeded (429)');
    }

    if (!response.ok) {
      throw new Error(`Gemini API error: HTTP ${response.status}`);
    }

    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!text) {
      throw new Error('Gemini returned empty response');
    }

    return text;
  } catch (err) {
    if (!gotResponse) {
      lastNetworkFailureTs = Date.now();
    }
    if (err.name === 'AbortError') {
      throw new Error(`Gemini request timed out (${REQUEST_TIMEOUT_MS}ms)`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
