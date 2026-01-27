// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Appointment, Extension } from '@medplum/fhirtypes';

const TELEMEDICINE_ROOM_URL_EXTENSION = 'https://fhir.medplum.com/StructureDefinition/telemedicine-room-url';
const TELEMEDICINE_ROOM_EXPIRY_EXTENSION = 'https://fhir.medplum.com/StructureDefinition/telemedicine-room-expiry';

interface DailyRoomResponse {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly created_at: string;
  readonly config: {
    readonly exp?: number;
    readonly nbf?: number;
  };
}

interface DailySecrets {
  readonly apiKey: string;
  readonly domain: string;
  readonly baseUrl?: string;
}

export async function handler(medplum: MedplumClient, event: BotEvent<Appointment>): Promise<Appointment> {
  const appointment = event.input;

  if (!appointment || appointment.resourceType !== 'Appointment') {
    throw new Error('Expected Appointment resource as input');
  }

  if (!isTelemedicineAppointment(appointment)) {
    console.log(`Appointment ${appointment.id} is not a telemedicine appointment, skipping room setup`);
    return appointment;
  }

  if (hasExistingVideoRoom(appointment)) {
    console.log(`Appointment ${appointment.id} already has a video room configured`);
    return appointment;
  }

  if (appointment.status === 'cancelled' || appointment.status === 'noshow') {
    console.log(`Appointment ${appointment.id} is ${appointment.status}, skipping room setup`);
    return appointment;
  }

  const secrets = getDailySecrets(event.secrets);
  const roomName = generateRoomName(appointment);
  const expiryTime = calculateRoomExpiry(appointment);

  const room = await createDailyRoom(secrets, roomName, expiryTime);

  const updatedAppointment = addVideoRoomToAppointment(appointment, room.url, expiryTime);

  const result = await medplum.updateResource(updatedAppointment);

  console.log(`Video room created for appointment ${appointment.id}: ${room.url}`);
  return result as Appointment;
}

function isTelemedicineAppointment(appointment: Appointment): boolean {
  const serviceType = appointment.serviceType?.[0]?.coding?.[0];
  if (serviceType?.code === 'telemedicine' || serviceType?.display?.toLowerCase().includes('telemedicine')) {
    return true;
  }

  const appointmentType = appointment.appointmentType?.coding?.[0];
  if (
    appointmentType?.code === 'VIRTUAL' ||
    appointmentType?.display?.toLowerCase().includes('virtual') ||
    appointmentType?.display?.toLowerCase().includes('telemedicine')
  ) {
    return true;
  }

  return false;
}

function hasExistingVideoRoom(appointment: Appointment): boolean {
  return appointment.extension?.some((ext) => ext.url === TELEMEDICINE_ROOM_URL_EXTENSION) ?? false;
}

function getDailySecrets(secrets: Record<string, { valueString?: string }>): DailySecrets {
  const apiKey = secrets['DAILY_API_KEY']?.valueString;
  const domain = secrets['DAILY_DOMAIN']?.valueString;

  if (!apiKey) {
    throw new Error('Missing DAILY_API_KEY in bot secrets');
  }

  if (!domain) {
    throw new Error('Missing DAILY_DOMAIN in bot secrets');
  }

  return {
    apiKey,
    domain,
    baseUrl: secrets['DAILY_BASE_URL']?.valueString || 'https://api.daily.co/v1',
  };
}

function generateRoomName(appointment: Appointment): string {
  const timestamp = Date.now().toString(36);
  const appointmentId = appointment.id?.substring(0, 8) || 'unknown';
  return `apt-${appointmentId}-${timestamp}`;
}

function calculateRoomExpiry(appointment: Appointment): number {
  const appointmentStart = appointment.start ? new Date(appointment.start) : new Date();
  const appointmentEnd = appointment.end ? new Date(appointment.end) : new Date(appointmentStart.getTime() + 60 * 60 * 1000);

  // Room expires 30 minutes after scheduled end time
  const bufferMinutes = 30;
  return Math.floor(appointmentEnd.getTime() / 1000) + bufferMinutes * 60;
}

async function createDailyRoom(secrets: DailySecrets, roomName: string, expiryTimestamp: number): Promise<DailyRoomResponse> {
  const response = await fetch(`${secrets.baseUrl}/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secrets.apiKey}`,
    },
    body: JSON.stringify({
      name: roomName,
      privacy: 'private',
      properties: {
        exp: expiryTimestamp,
        enable_chat: true,
        enable_screenshare: true,
        enable_knocking: true,
        start_video_off: false,
        start_audio_off: false,
        max_participants: 10,
        eject_at_room_exp: true,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Daily.co API error: ${response.status} - ${errorText}`);
  }

  const roomData = (await response.json()) as DailyRoomResponse;
  return {
    ...roomData,
    url: `https://${secrets.domain}/${roomData.name}`,
  };
}

function addVideoRoomToAppointment(appointment: Appointment, roomUrl: string, expiryTimestamp: number): Appointment {
  const existingExtensions = appointment.extension?.filter(
    (ext) => ext.url !== TELEMEDICINE_ROOM_URL_EXTENSION && ext.url !== TELEMEDICINE_ROOM_EXPIRY_EXTENSION
  ) ?? [];

  const newExtensions: Extension[] = [
    ...existingExtensions,
    {
      url: TELEMEDICINE_ROOM_URL_EXTENSION,
      valueUrl: roomUrl,
    },
    {
      url: TELEMEDICINE_ROOM_EXPIRY_EXTENSION,
      valueDateTime: new Date(expiryTimestamp * 1000).toISOString(),
    },
  ];

  return {
    ...appointment,
    extension: newExtensions,
  };
}

export async function deleteExpiredRoom(
  secrets: Record<string, { valueString?: string }>,
  roomName: string
): Promise<boolean> {
  const dailySecrets = getDailySecrets(secrets);

  const response = await fetch(`${dailySecrets.baseUrl}/rooms/${roomName}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${dailySecrets.apiKey}`,
    },
  });

  if (!response.ok && response.status !== 404) {
    console.error(`Failed to delete room ${roomName}: ${response.status}`);
    return false;
  }

  console.log(`Deleted room ${roomName}`);
  return true;
}

export async function createMeetingToken(
  secrets: Record<string, { valueString?: string }>,
  roomName: string,
  userName: string,
  isOwner: boolean = false
): Promise<string> {
  const dailySecrets = getDailySecrets(secrets);

  const response = await fetch(`${dailySecrets.baseUrl}/meeting-tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${dailySecrets.apiKey}`,
    },
    body: JSON.stringify({
      properties: {
        room_name: roomName,
        user_name: userName,
        is_owner: isOwner,
        enable_screenshare: true,
        start_video_off: false,
        start_audio_off: false,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Daily.co token error: ${response.status} - ${errorText}`);
  }

  const tokenData = (await response.json()) as { token: string };
  return tokenData.token;
}
