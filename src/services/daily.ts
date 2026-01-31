// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

const DAILY_API_URL = 'https://api.daily.co/v1';

export interface DailyRoom {
  id: string;
  name: string;
  url: string;
  created_at: string;
  config: DailyRoomConfig;
}

export interface DailyRoomConfig {
  exp?: number;
  nbf?: number;
  max_participants?: number;
  enable_chat?: boolean;
  enable_knocking?: boolean;
  enable_screenshare?: boolean;
  enable_recording?: string;
  start_video_off?: boolean;
  start_audio_off?: boolean;
}

export interface CreateRoomOptions {
  name?: string;
  expiryMinutes?: number;
  maxParticipants?: number;
  enableChat?: boolean;
  enableKnocking?: boolean;
  enableScreenshare?: boolean;
  startVideoOff?: boolean;
  startAudioOff?: boolean;
}

export interface DailyMeetingToken {
  token: string;
}

export interface CreateTokenOptions {
  roomName: string;
  userName?: string;
  userId?: string;
  isOwner?: boolean;
  expiryMinutes?: number;
}

function getDailyApiKey(): string {
  const apiKey = import.meta.env.VITE_DAILY_API_KEY;
  if (!apiKey) {
    throw new Error('VITE_DAILY_API_KEY environment variable is not set');
  }
  return apiKey;
}

function getDailyDomain(): string {
  const domain = import.meta.env.VITE_DAILY_DOMAIN;
  if (!domain) {
    throw new Error('VITE_DAILY_DOMAIN environment variable is not set');
  }
  return domain;
}

export async function createRoom(options: CreateRoomOptions = {}): Promise<DailyRoom> {
  const apiKey = getDailyApiKey();

  const expirySeconds = (options.expiryMinutes || 60) * 60;
  const exp = Math.floor(Date.now() / 1000) + expirySeconds;

  const config: DailyRoomConfig = {
    exp,
    max_participants: options.maxParticipants || 10,
    enable_chat: options.enableChat ?? true,
    enable_knocking: options.enableKnocking ?? false,
    enable_screenshare: options.enableScreenshare ?? true,
    start_video_off: options.startVideoOff ?? false,
    start_audio_off: options.startAudioOff ?? false,
  };

  const body: { name?: string; properties: DailyRoomConfig } = {
    properties: config,
  };

  if (options.name) {
    body.name = options.name;
  }

  const response = await fetch(`${DAILY_API_URL}/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to create Daily room: ${error}`);
  }

  return response.json();
}

export async function getRoom(roomName: string): Promise<DailyRoom | null> {
  const apiKey = getDailyApiKey();

  const response = await fetch(`${DAILY_API_URL}/rooms/${roomName}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get Daily room: ${error}`);
  }

  return response.json();
}

export async function deleteRoom(roomName: string): Promise<void> {
  const apiKey = getDailyApiKey();

  const response = await fetch(`${DAILY_API_URL}/rooms/${roomName}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  if (!response.ok && response.status !== 404) {
    const error = await response.text();
    throw new Error(`Failed to delete Daily room: ${error}`);
  }
}

export async function createMeetingToken(options: CreateTokenOptions): Promise<DailyMeetingToken> {
  const apiKey = getDailyApiKey();

  const expirySeconds = (options.expiryMinutes || 60) * 60;
  const exp = Math.floor(Date.now() / 1000) + expirySeconds;

  const body: Record<string, unknown> = {
    properties: {
      room_name: options.roomName,
      exp,
      is_owner: options.isOwner ?? false,
    },
  };

  if (options.userName) {
    (body.properties as Record<string, unknown>).user_name = options.userName;
  }

  if (options.userId) {
    (body.properties as Record<string, unknown>).user_id = options.userId;
  }

  const response = await fetch(`${DAILY_API_URL}/meeting-tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to create meeting token: ${error}`);
  }

  return response.json();
}

export function buildRoomUrl(roomName: string): string {
  const domain = getDailyDomain();
  return `https://${domain}.daily.co/${roomName}`;
}

export async function getOrCreateRoom(roomName: string, options: CreateRoomOptions = {}): Promise<DailyRoom> {
  const existing = await getRoom(roomName);
  if (existing) {
    return existing;
  }
  return createRoom({ ...options, name: roomName });
}

export function isDailyConfigured(): boolean {
  return !!(import.meta.env.VITE_DAILY_API_KEY && import.meta.env.VITE_DAILY_DOMAIN);
}
