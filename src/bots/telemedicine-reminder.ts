// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Appointment, Patient, Practitioner } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

interface TelemedicineReminderInput {
  readonly appointment: Appointment;
  readonly reminderType: '24h' | '1h' | 'immediate';
}

export async function handler(
  medplum: MedplumClient,
  event: BotEvent<Appointment | TelemedicineReminderInput>
): Promise<boolean> {
  let appointment: Appointment;
  let reminderType: '24h' | '1h' | 'immediate' = 'immediate';

  if ('appointment' in event.input && event.input.appointment) {
    appointment = event.input.appointment;
    reminderType = event.input.reminderType || 'immediate';
  } else if (event.input && 'resourceType' in event.input && event.input.resourceType === 'Appointment') {
    appointment = event.input as Appointment;
  } else {
    throw new Error('Expected Appointment resource or TelemedicineReminderInput as input');
  }

  if (appointment.status === 'cancelled' || appointment.status === 'noshow') {
    console.log(`Appointment ${appointment.id} is ${appointment.status}, skipping reminder`);
    return false;
  }

  const isTelemedicine = isTelemedicineAppointment(appointment);
  if (!isTelemedicine) {
    console.log(`Appointment ${appointment.id} is not a telemedicine appointment, skipping`);
    return false;
  }

  const patientRef = appointment.participant?.find((p) => p.actor?.reference?.startsWith('Patient/'))?.actor;
  if (!patientRef?.reference) {
    console.log(`No patient reference in appointment ${appointment.id}`);
    return false;
  }

  const patient = (await medplum.readReference(patientRef as { reference: string })) as Patient;
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS`);
    return false;
  }

  const practitionerRef = appointment.participant?.find((p) =>
    p.actor?.reference?.startsWith('Practitioner/')
  )?.actor;
  let practitionerName = 'your doctor';
  if (practitionerRef?.reference) {
    try {
      const practitioner = (await medplum.readReference(practitionerRef as { reference: string })) as Practitioner;
      practitionerName = `Dr. ${practitioner.name?.[0]?.family || practitioner.name?.[0]?.given?.[0] || 'your doctor'}`;
    } catch {
      // Practitioner lookup failed, use default name
    }
  }

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const appointmentDate = appointment.start ? new Date(appointment.start) : null;

  if (!appointmentDate) {
    console.log(`No start time for appointment ${appointment.id}`);
    return false;
  }

  const dateStr = appointmentDate.toLocaleDateString('en-NG', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeStr = appointmentDate.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const videoUrl = getVideoRoomUrl(appointment, event.secrets);
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';

  const message = buildReminderMessage({
    reminderType,
    patientName,
    hospitalName,
    practitionerName,
    dateStr,
    timeStr,
    videoUrl,
  });

  const secrets = getTermiiSecrets(event.secrets);
  const formattedPhone = formatNigerianPhone(phone);

  await sendSMS(secrets, {
    to: formattedPhone,
    sms: message,
    channel: 'dnd',
  });

  console.log(
    `Telemedicine ${reminderType} reminder sent to patient ${patient.id} for appointment ${appointment.id}`
  );
  return true;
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

  const hasVideoExtension = appointment.extension?.some(
    (ext) =>
      ext.url === 'https://fhir.medplum.com/StructureDefinition/telemedicine-room-url' ||
      ext.url?.includes('video-room')
  );

  return hasVideoExtension || false;
}

function getVideoRoomUrl(
  appointment: Appointment,
  secrets: Record<string, { valueString?: string }>
): string | undefined {
  const videoExtension = appointment.extension?.find(
    (ext) =>
      ext.url === 'https://fhir.medplum.com/StructureDefinition/telemedicine-room-url' ||
      ext.url?.includes('video-room')
  );

  if (videoExtension?.valueUrl) {
    return videoExtension.valueUrl;
  }

  const portalUrl = secrets['PATIENT_PORTAL_URL']?.valueString;
  if (portalUrl && appointment.id) {
    return `${portalUrl}/video/${appointment.id}`;
  }

  return undefined;
}

interface ReminderMessageParams {
  reminderType: '24h' | '1h' | 'immediate';
  patientName: string;
  hospitalName: string;
  practitionerName: string;
  dateStr: string;
  timeStr: string;
  videoUrl?: string;
}

function buildReminderMessage(params: ReminderMessageParams): string {
  const { reminderType, patientName, hospitalName, practitionerName, dateStr, timeStr, videoUrl } = params;

  let message: string;

  switch (reminderType) {
    case '24h':
      message =
        `Dear ${patientName}, reminder: You have a video consultation with ${practitionerName} ` +
        `tomorrow at ${timeStr}. Please ensure you have a stable internet connection and a quiet space.`;
      break;

    case '1h':
      message =
        `Dear ${patientName}, your video consultation with ${practitionerName} starts in 1 hour. ` +
        `Please test your camera and microphone before joining.`;
      break;

    case 'immediate':
    default:
      message =
        `Dear ${patientName}, your video consultation with ${practitionerName} at ${hospitalName} ` +
        `is scheduled for ${dateStr} at ${timeStr}.`;
      break;
  }

  if (videoUrl) {
    message += ` Join here: ${videoUrl}`;
  } else {
    message += ` You will receive a link to join before your appointment.`;
  }

  if (reminderType === '24h') {
    message += ` Tips: Use Chrome or Safari browser. Allow camera/mic access when prompted.`;
  }

  return message;
}
