export const USER_AGENT =
  'seo-audit/0.1 (+https://github.com/; technical SEO auditor)';

export interface FetchResult {
  ok: boolean;
  status: number;
  url: string;
  finalUrl: string;
  contentType: string;
  body: string;
  error?: string;
}

const DEFAULT_TIMEOUT = 15000;

/** GET a URL as text with a timeout and a polite UA. Never throws. */
export async function fetchText(
  url: string,
  timeout = DEFAULT_TIMEOUT
): Promise<FetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
      redirect: 'follow',
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') ?? '';
    // Only read body for text-ish responses to avoid slurping binaries.
    const body =
      /text|json|xml|html|javascript/i.test(contentType) || contentType === ''
        ? await res.text()
        : '';
    return {
      ok: res.ok,
      status: res.status,
      url,
      finalUrl: res.url || url,
      contentType,
      body,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      url,
      finalUrl: url,
      contentType: '',
      body: '',
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface HeadResult {
  ok: boolean;
  status: number;
  contentType: string;
  contentLength?: number;
  error?: string;
}

/** HEAD a URL, falling back to GET when HEAD is unsupported. Never throws. */
export async function headOrGet(
  url: string,
  timeout = DEFAULT_TIMEOUT
): Promise<HeadResult> {
  const attempt = async (method: 'HEAD' | 'GET'): Promise<HeadResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'follow',
        signal: controller.signal,
      });
      const len = res.headers.get('content-length');
      return {
        ok: res.ok,
        status: res.status,
        contentType: res.headers.get('content-type') ?? '',
        contentLength: len ? Number(len) : undefined,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        contentType: '',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const head = await attempt('HEAD');
  // Some servers return 405/501 for HEAD — retry with GET.
  if (head.status === 405 || head.status === 501 || head.status === 0) {
    return attempt('GET');
  }
  return head;
}
