export interface DesktopApiClientConfig {
  apiBaseUrl: string | null;
  desktopToken: string | null;
}

const clientConfig: DesktopApiClientConfig = {
  apiBaseUrl: null,
  desktopToken: null,
};

export function configureDesktopApiClient(next: Partial<DesktopApiClientConfig>): void {
  if (next.apiBaseUrl !== undefined) {
    clientConfig.apiBaseUrl = next.apiBaseUrl ? next.apiBaseUrl.trim().replace(/\/+$/, '') : null;
  }
  if (next.desktopToken !== undefined) {
    clientConfig.desktopToken = next.desktopToken ? next.desktopToken.trim() : null;
  }
}

export function getDesktopApiClientConfig(): DesktopApiClientConfig {
  return { ...clientConfig };
}

export function resolveDesktopApiUrl(explicitBaseUrl: string, endpointPath: string): string {
  const cleanExplicit = explicitBaseUrl.trim().replace(/\/+$/, '');
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  if (cleanExplicit) {
    return `${cleanExplicit}${cleanPath}`;
  }
  if (clientConfig.apiBaseUrl) {
    return `${clientConfig.apiBaseUrl}${cleanPath}`;
  }
  return cleanPath;
}

export function buildDesktopApiHeaders(
  baseHeaders?: HeadersInit,
): Record<string, string> | undefined {
  const result: Record<string, string> = {};
  if (baseHeaders) {
    if (baseHeaders instanceof Headers) {
      baseHeaders.forEach((v, k) => {
        result[k] = v;
      });
    } else if (Array.isArray(baseHeaders)) {
      for (const [k, v] of baseHeaders) {
        result[k] = v;
      }
    } else {
      Object.assign(result, baseHeaders);
    }
  }

  if (clientConfig.desktopToken) {
    result['X-VO-Desktop-Token'] = clientConfig.desktopToken;
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

export async function desktopApiFetch(
  endpointPath: string,
  init: RequestInit = {},
  explicitBaseUrl = '',
): Promise<Response> {
  const url = resolveDesktopApiUrl(explicitBaseUrl, endpointPath);
  const headers = buildDesktopApiHeaders(init.headers);
  return fetch(url, headers ? { ...init, headers } : init);
}

export interface DesktopBackendMetrics {
  ok: boolean;
  pid: number;
  uptimeSec: number;
  port: number;
  localOnly: boolean;
  desktopMode: boolean;
  runtimeMode: 'installer' | 'portable' | 'web';
  memory: {
    rssBytes: number;
    heapTotalBytes: number;
    heapUsedBytes: number;
    externalBytes: number;
    arrayBuffersBytes: number;
  };
}

export async function fetchDesktopBackendMetrics(
  explicitBaseUrl = '',
): Promise<DesktopBackendMetrics | null> {
  try {
    const res = await desktopApiFetch('/api/desktop/metrics', {}, explicitBaseUrl);
    if (!res.ok) return null;
    const payload = (await res.json()) as Partial<DesktopBackendMetrics>;
    if (!payload.ok || !payload.memory) return null;
    return payload as DesktopBackendMetrics;
  } catch {
    return null;
  }
}
