import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { getRepository } from '../db/store.js';
import { handleApiRequest } from './service.js';

function resolveCorsOrigin(requestOrigin?: string): string {
  const configured = (process.env.ALLOWED_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (requestOrigin && configured.includes(requestOrigin)) {
    return requestOrigin;
  }
  return configured[0] ?? 'http://localhost:3000';
}

function buildHeaders(origin: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    'access-control-allow-headers': 'content-type,authorization',
    'vary': 'Origin',
    'x-content-type-options': 'nosniff',
  };
}

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyStructuredResultV2> {
  const requestOrigin = event.headers?.origin ?? event.headers?.Origin;
  const corsOrigin = resolveCorsOrigin(requestOrigin);
  const headers = buildHeaders(corsOrigin);

  const method = event.requestContext?.http?.method ?? 'GET';
  const path = event.rawPath ?? '/';

  if (method.toUpperCase() === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  try {
    const rawBody = event.isBase64Encoded && event.body
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body;

    const repo = getRepository();
    const res = await handleApiRequest({ method, path, rawBody, repo });
    return {
      statusCode: res.statusCode,
      headers,
      body: JSON.stringify(res.body),
    };
  } catch (err) {
    console.error(
      JSON.stringify({
        level: 'ERROR',
        event: 'unhandled_lambda_error',
        path,
        method,
        message: err instanceof Error ? err.message : 'Unknown error',
      })
    );
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        ok: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        },
      }),
    };
  }
}
