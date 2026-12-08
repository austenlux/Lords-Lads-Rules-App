/**
 * src/buildInfo.js is generated at build time and gitignored, so it may not
 * exist (fresh clone, CI before sync:build-info). The virtual mock makes the
 * import resolve either way and pins deterministic test keys.
 */
const DEFAULT_BUILD_INFO = {
  GEMINI_API_KEY_ANDROID: 'test-android-key',
  GEMINI_API_KEY_IOS: 'test-ios-key',
  ANDROID_CERT_SHA1: 'test-cert-sha1',
};
const mockBuildInfo = { ...DEFAULT_BUILD_INFO };

jest.mock('../src/buildInfo', () => mockBuildInfo, { virtual: true });

const START = new Date('2026-01-01T12:00:00Z');
const ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * Load a fresh copy of geminiService (module-level key + usage counters are
 * evaluated at import time) for the given platform and build info.
 */
function loadService({ os = 'android', buildInfo = {} } = {}) {
  jest.resetModules();
  Object.keys(mockBuildInfo).forEach((k) => delete mockBuildInfo[k]);
  Object.assign(mockBuildInfo, DEFAULT_BUILD_INFO, buildInfo);
  require('react-native').Platform.OS = os;
  return require('../src/services/geminiService');
}

function okResponse(data) {
  return { ok: true, status: 200, json: jest.fn(() => Promise.resolve(data)) };
}

function errorResponse(status) {
  return { ok: false, status, json: jest.fn(() => Promise.resolve({ error: { code: status } })) };
}

function candidateText(text) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  global.fetch = jest.fn(() => Promise.resolve(okResponse(candidateText('ok'))));
});

afterEach(() => {
  jest.useRealTimers();
});

describe('GEMINI_MODEL', () => {
  it('is gemini-2.5-flash and is used in the endpoint', async () => {
    const svc = loadService();
    expect(svc.GEMINI_MODEL).toBe('gemini-2.5-flash');
    await svc.askGemini('q');
    expect(global.fetch.mock.calls[0][0]).toBe(ENDPOINT);
  });
});

describe('isGeminiConfigured', () => {
  it('is true when the platform key is set (Android)', () => {
    expect(loadService({ os: 'android' }).isGeminiConfigured()).toBe(true);
  });

  it('is true when the platform key is set (iOS)', () => {
    expect(loadService({ os: 'ios' }).isGeminiConfigured()).toBe(true);
  });

  it('is false when the platform key is empty', () => {
    expect(
      loadService({ os: 'android', buildInfo: { GEMINI_API_KEY_ANDROID: '' } }).isGeminiConfigured(),
    ).toBe(false);
    expect(
      loadService({ os: 'ios', buildInfo: { GEMINI_API_KEY_IOS: '' } }).isGeminiConfigured(),
    ).toBe(false);
  });

  it('only looks at the current platform key', () => {
    const svc = loadService({ os: 'ios', buildInfo: { GEMINI_API_KEY_ANDROID: '' } });
    expect(svc.isGeminiConfigured()).toBe(true);
  });

  it('is false when buildInfo does not export a key', () => {
    const svc = loadService({ buildInfo: { GEMINI_API_KEY_ANDROID: undefined } });
    expect(svc.isGeminiConfigured()).toBe(false);
  });
});

describe('askGemini request', () => {
  it('rejects without calling the network when no key is configured', async () => {
    const svc = loadService({ buildInfo: { GEMINI_API_KEY_ANDROID: '' } });
    await expect(svc.askGemini('q')).rejects.toThrow('Gemini API key not configured');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(svc.getGeminiUsageStats().callsThisSession).toBe(0);
  });

  it('POSTs the prompt with generation and safety settings', async () => {
    const svc = loadService();
    await svc.askGemini('How do I win?');

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toBe(ENDPOINT);
    expect(opts.method).toBe('POST');
    expect(opts.signal).toBeInstanceOf(global.AbortSignal);
    expect(JSON.parse(opts.body)).toEqual({
      contents: [{ parts: [{ text: 'How do I win?' }] }],
      generationConfig: { temperature: 0.3 },
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_NONE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_NONE' },
      ],
    });
  });

  it('sends the Android key and app-restriction headers on Android', async () => {
    const svc = loadService({ os: 'android' });
    await svc.askGemini('q');

    expect(global.fetch.mock.calls[0][1].headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'test-android-key',
      'X-Android-Package': 'com.lux.lnlrules',
      'X-Android-Cert': 'test-cert-sha1',
    });
  });

  it('sends the iOS key and bundle header on iOS', async () => {
    const svc = loadService({ os: 'ios' });
    await svc.askGemini('q');

    expect(global.fetch.mock.calls[0][1].headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'test-ios-key',
      'X-Ios-Bundle-Identifier': 'com.lux.lnlrules',
    });
  });

  it('keeps a prompt with quotes and newlines intact in the JSON body', async () => {
    const svc = loadService();
    const prompt = 'Line 1\n"quoted" \\ backslash\n## <role>';
    await svc.askGemini(prompt);
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).contents[0].parts[0].text).toBe(prompt);
  });
});

describe('askGemini response handling', () => {
  it('returns the first candidate text, trimmed', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(okResponse(candidateText('  Hammer the nail.\n')));
    await expect(svc.askGemini('q')).resolves.toBe('Hammer the nail.');
  });

  it('uses only the first part of the first candidate', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(
      okResponse({
        candidates: [
          { content: { parts: [{ text: 'first' }, { text: 'second' }] } },
          { content: { parts: [{ text: 'other candidate' }] } },
        ],
      }),
    );
    await expect(svc.askGemini('q')).resolves.toBe('first');
  });

  it('maps HTTP 429 to a rate-limit error and records when it happened', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(errorResponse(429));

    await expect(svc.askGemini('q')).rejects.toThrow('Rate limit exceeded (429)');
    expect(svc.getGeminiUsageStats().lastRateLimitAt).toBe(START.toLocaleString());
  });

  it.each([400, 403, 500, 503])('maps HTTP %i to a Gemini API error', async (status) => {
    const svc = loadService();
    global.fetch.mockResolvedValue(errorResponse(status));

    await expect(svc.askGemini('q')).rejects.toThrow(`Gemini API error: HTTP ${status}`);
    expect(svc.getGeminiUsageStats().lastRateLimitAt).toBeNull();
  });

  it.each([
    ['an empty object', {}],
    ['no candidates', { candidates: [] }],
    ['a candidate without content', { candidates: [{}] }],
    ['no parts', { candidates: [{ content: { parts: [] } }] }],
    ['whitespace-only text', candidateText('   \n ')],
    ['null', null],
  ])('treats %s as an empty response', async (_label, data) => {
    const svc = loadService();
    global.fetch.mockResolvedValue(okResponse(data));
    await expect(svc.askGemini('q')).rejects.toThrow('Gemini returned empty response');
  });

  it('treats a prompt blocked for safety as an empty response', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(okResponse({ promptFeedback: { blockReason: 'SAFETY' } }));
    await expect(svc.askGemini('q')).rejects.toThrow('Gemini returned empty response');
  });

  it('treats a candidate stopped for safety (no content) as an empty response', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(
      okResponse({ candidates: [{ finishReason: 'SAFETY', safetyRatings: [] }] }),
    );
    await expect(svc.askGemini('q')).rejects.toThrow('Gemini returned empty response');
  });

  it('rethrows network errors unchanged', async () => {
    const svc = loadService();
    const netErr = new TypeError('Network request failed');
    global.fetch.mockRejectedValue(netErr);
    await expect(svc.askGemini('q')).rejects.toBe(netErr);
  });

  it('rethrows JSON parse errors', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token <')),
    });
    await expect(svc.askGemini('q')).rejects.toThrow(SyntaxError);
  });
});

describe('askGemini timeout', () => {
  /** fetch that never settles on its own and rejects like a real fetch on abort. */
  function hangingFetch() {
    global.fetch = jest.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
    );
  }

  it('aborts the request after 15s and reports a timeout', async () => {
    const svc = loadService();
    hangingFetch();

    // Capture the outcome up front so the rejection is never unhandled.
    const outcome = svc.askGemini('q').then(() => null, (err) => err);

    const { signal } = global.fetch.mock.calls[0][1];
    await jest.advanceTimersByTimeAsync(14_999);
    expect(signal.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    const err = await outcome;
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toBe('Gemini request timed out (15000ms)');
  });

  it('clears the timeout once the request settles', async () => {
    const svc = loadService();
    await svc.askGemini('q');
    expect(jest.getTimerCount()).toBe(0);

    global.fetch.mockResolvedValue(errorResponse(500));
    await expect(svc.askGemini('q')).rejects.toThrow();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not abort a request that finishes in time', async () => {
    const svc = loadService();
    await svc.askGemini('q');
    const { signal } = global.fetch.mock.calls[0][1];
    await jest.advanceTimersByTimeAsync(20_000);
    expect(signal.aborted).toBe(false);
  });
});

describe('getGeminiUsageStats', () => {
  it('starts empty', () => {
    expect(loadService().getGeminiUsageStats()).toEqual({
      callsThisSession: 0,
      callsLastMinute: 0,
      lastRateLimitAt: null,
    });
  });

  it('counts every attempted call, including failed ones', async () => {
    const svc = loadService();
    await svc.askGemini('a');
    global.fetch.mockResolvedValueOnce(errorResponse(500));
    await expect(svc.askGemini('b')).rejects.toThrow();

    expect(svc.getGeminiUsageStats()).toMatchObject({ callsThisSession: 2, callsLastMinute: 2 });
  });

  it('only counts calls from the last 60s in callsLastMinute', async () => {
    const svc = loadService();
    await svc.askGemini('a');
    jest.setSystemTime(START.getTime() + 30_000);
    await svc.askGemini('b');

    jest.setSystemTime(START.getTime() + 60_001);
    expect(svc.getGeminiUsageStats().callsLastMinute).toBe(1);

    jest.setSystemTime(START.getTime() + 90_001);
    expect(svc.getGeminiUsageStats().callsLastMinute).toBe(0);
  });

  it('keeps the most recent rate-limit time', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(errorResponse(429));
    await expect(svc.askGemini('a')).rejects.toThrow();

    const later = new Date(START.getTime() + 5 * 60_000);
    jest.setSystemTime(later);
    await expect(svc.askGemini('b')).rejects.toThrow();

    expect(svc.getGeminiUsageStats().lastRateLimitAt).toBe(later.toLocaleString());
  });

  // Regression test (was a bug).
  it('callsThisSession counts all calls in the session, not just the last minute', async () => {
    const svc = loadService();
    await svc.askGemini('a');
    await svc.askGemini('b');
    jest.setSystemTime(START.getTime() + 2 * 60_000);
    await svc.askGemini('c');

    expect(svc.getGeminiUsageStats().callsThisSession).toBe(3);
  });
});

describe('offline backoff', () => {
  it('is not offline before any request', () => {
    const svc = loadService();
    expect(svc.isCloudLikelyOffline()).toBe(false);
  });

  it('marks cloud offline after a network-level failure, for OFFLINE_BACKOFF_MS', async () => {
    const svc = loadService();
    global.fetch.mockRejectedValue(new TypeError('Network request failed'));
    await expect(svc.askGemini('q')).rejects.toThrow('Network request failed');

    expect(svc.isCloudLikelyOffline()).toBe(true);
    expect(svc.isCloudLikelyOffline(Date.now() + svc.OFFLINE_BACKOFF_MS - 1)).toBe(true);
    expect(svc.isCloudLikelyOffline(Date.now() + svc.OFFLINE_BACKOFF_MS)).toBe(false);
  });

  it('does not mark offline after a timeout (slow answer on a live connection)', async () => {
    const svc = loadService();
    global.fetch.mockImplementation((_, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    }));
    const pending = svc.askGemini('q');
    jest.advanceTimersByTime(15_000);
    await expect(pending).rejects.toThrow('timed out');
    expect(svc.isCloudLikelyOffline()).toBe(false);
  });

  it('ignores a connection failure from a request older than a newer success', async () => {
    const svc = loadService();
    let rejectOld;
    global.fetch
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectOld = reject; }))
      .mockResolvedValueOnce(okResponse(candidateText('fresh')));

    const oldRequest = svc.askGemini('probe');
    await expect(svc.askGemini('question')).resolves.toBe('fresh');
    rejectOld(new TypeError('Network request failed'));
    await expect(oldRequest).rejects.toThrow('Network request failed');

    expect(svc.isCloudLikelyOffline()).toBe(false);
  });

  it('does not mark offline for HTTP errors (the network is up)', async () => {
    const svc = loadService();
    global.fetch.mockResolvedValue(errorResponse(500));
    await expect(svc.askGemini('q')).rejects.toThrow('HTTP 500');
    global.fetch.mockResolvedValue(errorResponse(429));
    await expect(svc.askGemini('q')).rejects.toThrow('429');
    expect(svc.isCloudLikelyOffline()).toBe(false);
  });

  it('clears the offline mark on the next request that gets a response', async () => {
    const svc = loadService();
    global.fetch.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(svc.askGemini('q')).rejects.toThrow();
    expect(svc.isCloudLikelyOffline()).toBe(true);

    await expect(svc.askGemini('q')).resolves.toBe('ok');
    expect(svc.isCloudLikelyOffline()).toBe(false);
  });
});
