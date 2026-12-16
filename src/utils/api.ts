import { LocalStoreError, localStore } from './localStore';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let onSessionExpiredHandler: (() => void) | null = null;

export function setOnSessionExpired(handler: (() => void) | null) {
  onSessionExpiredHandler = handler;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, method = 'GET', body } = options;

  let parsedBody: unknown = undefined;
  if (typeof body === 'string' && body.length > 0) {
    try {
      parsedBody = JSON.parse(body);
    } catch {
      throw new ApiError('Dữ liệu yêu cầu không hợp lệ.', 400);
    }
  } else if (body !== undefined && body !== null) {
    parsedBody = body;
  }

  try {
    return await localStore.handleRequest<T>(path, method, parsedBody);
  } catch (err) {
    if (err instanceof LocalStoreError) {
      if (err.status === 401 && !skipAuthRefresh && !path.startsWith('/api/auth/')) {
        onSessionExpiredHandler?.();
      }
      throw new ApiError(err.message, err.status);
    }
    throw new ApiError(
      err instanceof Error ? err.message : 'Đã xảy ra lỗi không xác định.',
      500
    );
  }
}
