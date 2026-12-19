import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * PortOne V2 웹훅 서명 검증 (Standard Webhooks 규격).
 *  · 헤더: webhook-id / webhook-timestamp / webhook-signature
 *  · 서명: base64(HMAC-SHA256(base64decode(secret), `${id}.${timestamp}.${rawBody}`))
 *  · webhook-signature 값은 "v1,<base64>" 형태가 공백으로 여러 개 올 수 있다.
 *  · PORTONE_WEBHOOK_SECRET 시크릿은 보통 `whsec_` 접두사 뒤가 base64 다.
 *
 * 이 검증은 보조 수단이다. 상태 변경은 항상 PortOne 결제 단건 조회 결과로만 판정한다
 * (서명이 없거나 시크릿이 미설정이어도 위조된 본문으로 주문·권한을 바꿀 수 없다).
 */
export const PORTONE_WEBHOOK_TOLERANCE_SECONDS = 300;

export interface PortoneWebhookSignatureInput {
  secret: string;
  rawBody: string;
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
  nowMs?: number;
  toleranceSeconds?: number;
}

export interface PortoneWebhookSignatureResult {
  valid: boolean;
  reason?: string;
}

export function verifyPortoneWebhookSignature(input: PortoneWebhookSignatureInput): PortoneWebhookSignatureResult {
  const secret = (input.secret ?? '').trim();
  if (!secret) return { valid: false, reason: 'SECRET_MISSING' };
  if (!input.webhookId || !input.webhookTimestamp || !input.webhookSignature) return { valid: false, reason: 'HEADERS_MISSING' };

  const timestampText = input.webhookTimestamp.trim();
  if (!/^\d+$/.test(timestampText)) return { valid: false, reason: 'TIMESTAMP_INVALID' };
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const tolerance = input.toleranceSeconds ?? PORTONE_WEBHOOK_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - Number(timestampText)) > tolerance) return { valid: false, reason: 'TIMESTAMP_OUT_OF_RANGE' };

  const secretBody = secret.startsWith('whsec_') ? secret.slice('whsec_'.length) : secret;
  const secretBytes = Buffer.from(secretBody, 'base64');
  if (!secretBytes.length) return { valid: false, reason: 'SECRET_INVALID' };

  const expected = createHmac('sha256', secretBytes)
    .update(`${input.webhookId}.${timestampText}.${input.rawBody}`, 'utf8')
    .digest();

  const candidates = input.webhookSignature
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const comma = part.indexOf(',');
      if (comma < 0) return null;
      return { version: part.slice(0, comma), signature: part.slice(comma + 1) };
    })
    .filter((entry): entry is { version: string; signature: string } => entry !== null && entry.version === 'v1');

  for (const candidate of candidates) {
    let bytes: Buffer;
    try {
      bytes = Buffer.from(candidate.signature, 'base64');
    } catch {
      continue;
    }
    if (bytes.length === expected.length && timingSafeEqual(bytes, expected)) return { valid: true };
  }
  return { valid: false, reason: 'SIGNATURE_MISMATCH' };
}
