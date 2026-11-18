import type { WebTriggerRequest, WebTriggerResponse } from '@forge/api';
import type { Args } from './op';
import { runOp } from './ops';

const JSON_HEADERS = { 'Content-Type': ['application/json'] };

export async function webtrigger(request: WebTriggerRequest): Promise<WebTriggerResponse> {
  const name = request.queryParameters?.op?.[0] ?? '';
  let args: Args = {};
  try {
    args = request.body ? (JSON.parse(request.body) as Args) : {};
  } catch {
    return { statusCode: 400, headers: JSON_HEADERS, body: '{"error":"The body is not JSON"}' };
  }
  const record = await runOp('app', name, args);
  return { statusCode: 200, headers: JSON_HEADERS, body: JSON.stringify(record, null, 2) };
}
