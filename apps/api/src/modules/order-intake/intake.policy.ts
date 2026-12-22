import { createHmac, timingSafeEqual } from 'node:crypto';

export function validShopifySignature(raw: Buffer, signature: string, secret: string): boolean {
  if (!secret || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  const actual = Buffer.from(signature, 'base64');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function intakeDecision(review: any): 'ignored' | 'awaiting_data' | 'ready' {
  if (!review.orderUsable) return 'ignored';
  if (!review.matchedLines?.length || review.matchedLines.some((line: any) => !line.mapping)) return 'awaiting_data';
  if (review.results.some((result: any) => result.seller.active && result.seller.hasIdentity && !result.history)) return 'awaiting_data';
  return 'ready';
}
