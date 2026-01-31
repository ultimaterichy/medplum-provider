// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { Appointment, Encounter, Patient, Practitioner } from '@medplum/fhirtypes';

export type VideoProvider = 'daily' | 'twilio' | 'jitsi' | 'agora';

export type CallStatus = 'waiting' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';

export type ParticipantType = 'provider' | 'patient' | 'interpreter' | 'caregiver';

export interface VideoRoomConfig {
  roomUrl: string;
  roomName: string;
  token?: string;
  expiresAt?: string;
}

export interface TelemedicineAppointment {
  appointment: Appointment;
  patient?: Patient;
  provider?: Practitioner;
  roomConfig?: VideoRoomConfig;
  status: 'scheduled' | 'waiting' | 'in-progress' | 'completed' | 'cancelled' | 'no-show';
}

export interface CallParticipant {
  id: string;
  name: string;
  type: ParticipantType;
  isLocal: boolean;
  hasVideo: boolean;
  hasAudio: boolean;
  isSpeaking: boolean;
  joinedAt: Date;
}

export interface CallState {
  status: CallStatus;
  participants: CallParticipant[];
  localParticipant?: CallParticipant;
  duration: number;
  isRecording: boolean;
  isScreenSharing: boolean;
  networkQuality: 'good' | 'fair' | 'poor' | 'unknown';
}

export interface DeviceState {
  hasCamera: boolean;
  hasMicrophone: boolean;
  hasSpeaker: boolean;
  cameraEnabled: boolean;
  microphoneEnabled: boolean;
  selectedCamera?: string;
  selectedMicrophone?: string;
  selectedSpeaker?: string;
  availableCameras: MediaDeviceInfo[];
  availableMicrophones: MediaDeviceInfo[];
  availableSpeakers: MediaDeviceInfo[];
}

export interface TelemedicineEncounter extends Encounter {
  extension?: Array<{
    url: string;
    valueString?: string;
    valueInteger?: number;
    valueDateTime?: string;
  }>;
}

export interface PreVisitData {
  chiefComplaint: string;
  symptoms: string[];
  symptomDuration: string;
  currentMedications: string;
  allergies: string;
  additionalNotes: string;
  uploadedDocuments: string[];
}

export interface PostVisitSummary {
  encounterId: string;
  diagnosis: string[];
  prescriptions: string[];
  labOrders: string[];
  followUpDate?: string;
  instructions: string;
  providerNotes: string;
}

export const TELEMEDICINE_ENCOUNTER_CLASS = {
  system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
  code: 'VR',
  display: 'Virtual',
};

export const TELEMEDICINE_SERVICE_TYPE = {
  system: 'http://snomed.info/sct',
  code: '448337001',
  display: 'Telemedicine consultation',
};

export const TELEMEDICINE_EXTENSION_URLS = {
  roomUrl: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-room-url',
  callDuration: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-call-duration',
  recordingUrl: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-recording-url',
  deviceInfo: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-device-info',
};
