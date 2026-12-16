export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let onSessionExpiredHandler: (() => void) | null = null;
let refreshPromise: Promise<boolean> | null = null;

export function setOnSessionExpired(handler: (() => void) | null) {
  onSessionExpiredHandler = handler;
}

async function tryRefreshSession(): Promise<boolean> {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'X-Requested-With': 'fetch',
        'Content-Type': 'application/json',
      },
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('X-Requested-With')) {
    mergedHeaders.set('X-Requested-With', 'fetch');
  }
  if (rest.body && typeof rest.body === 'string' && !mergedHeaders.has('Content-Type')) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  let res = await fetch(path, {
    ...rest,
    credentials: 'include',
    headers: mergedHeaders,
  });

  if (res.status === 401 && !skipAuthRefresh && !path.startsWith('/api/auth/')) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      res = await fetch(path, {
        ...rest,
        credentials: 'include',
        headers: mergedHeaders,
      });
    } else {
      onSessionExpiredHandler?.();
    }
  }

  let data: Record<string, unknown> = {};
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = (await res.json()) as Record<string, unknown>;
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Đã xảy ra lỗi (${res.status}). Vui lòng thử lại.`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}
