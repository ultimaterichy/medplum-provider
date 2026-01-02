// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

export interface TermiiMessageRequest {
  readonly to: string;
  readonly from: string;
  readonly sms: string;
  readonly type?: 'plain' | 'unicode';
  readonly channel?: 'generic' | 'dnd';
}

export interface TermiiMessageResponse {
  readonly code: string;
  readonly balance: number;
  readonly message_id: string;
  readonly message: string;
  readonly user: string;
}

export interface TermiiSecrets {
  readonly apiKey: string;
  readonly senderId: string;
  readonly baseUrl?: string;
}

const DEFAULT_BASE_URL = 'https://api.ng.termii.com';

export async function sendSMS(
  secrets: TermiiSecrets,
  request: Omit<TermiiMessageRequest, 'from'>
): Promise<TermiiMessageResponse> {
  const baseUrl = secrets.baseUrl || DEFAULT_BASE_URL;

  const payload = {
    api_key: secrets.apiKey,
    to: request.to,
    from: secrets.senderId,
    sms: request.sms,
    type: request.type || 'plain',
    channel: request.channel || 'dnd',
  };

  const response = await fetch(`${baseUrl}/api/sms/send`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Termii API error: ${response.status} - ${errorText}`);
  }

  return response.json() as Promise<TermiiMessageResponse>;
}

export function formatNigerianPhone(phone: string): string {
  let cleaned = phone.replace(/\D/g, '');

  if (cleaned.startsWith('0')) {
    cleaned = '234' + cleaned.substring(1);
  } else if (!cleaned.startsWith('234')) {
    cleaned = '234' + cleaned;
  }

  return cleaned;
}

export function getTermiiSecrets(secrets: Record<string, { valueString?: string }>): TermiiSecrets {
  const apiKey = secrets['TERMII_API_KEY']?.valueString;
  const senderId = secrets['TERMII_SENDER_ID']?.valueString;

  if (!apiKey) {
    throw new Error('Missing TERMII_API_KEY in bot secrets');
  }

  if (!senderId) {
    throw new Error('Missing TERMII_SENDER_ID in bot secrets');
  }

  return {
    apiKey,
    senderId,
    baseUrl: secrets['TERMII_BASE_URL']?.valueString,
  };
}
