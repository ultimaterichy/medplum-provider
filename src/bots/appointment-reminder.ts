// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Appointment, Patient } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

export async function handler(medplum: MedplumClient, event: BotEvent<Appointment>): Promise<boolean> {
  const appointment = event.input;

  if (!appointment || appointment.resourceType !== 'Appointment') {
    throw new Error('Expected Appointment resource as input');
  }

  if (appointment.status === 'cancelled' || appointment.status === 'noshow') {
    console.log(`Appointment ${appointment.id} is ${appointment.status}, skipping reminder`);
    return false;
  }

  const patientRef = appointment.participant?.find((p) => p.actor?.reference?.startsWith('Patient/'))?.actor;
  if (!patientRef?.reference) {
    console.log(`No patient reference in appointment ${appointment.id}`);
    return false;
  }

  const patient = await medplum.readReference(patientRef as { reference: string }) as Patient;
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS`);
    return false;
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

  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';
  const message = `Dear ${patientName}, this is a reminder for your appointment at ${hospitalName} on ${dateStr} at ${timeStr}. Please arrive 15 minutes early. Reply CANCEL to cancel.`;

  const secrets = getTermiiSecrets(event.secrets);
  const formattedPhone = formatNigerianPhone(phone);

  await sendSMS(secrets, {
    to: formattedPhone,
    sms: message,
    channel: 'dnd',
  });

  console.log(`Appointment reminder sent to patient ${patient.id} for appointment ${appointment.id}`);
  return true;
}
