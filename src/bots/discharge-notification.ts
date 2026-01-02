// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

export async function handler(medplum: MedplumClient, event: BotEvent<Encounter>): Promise<boolean> {
  const encounter = event.input;

  if (!encounter || encounter.resourceType !== 'Encounter') {
    throw new Error('Expected Encounter resource as input');
  }

  if (encounter.status !== 'finished') {
    console.log(`Encounter ${encounter.id} status is ${encounter.status}, not finished`);
    return false;
  }

  const isInpatient = encounter.class?.code === 'IMP' || encounter.class?.code === 'ACUTE';
  if (!isInpatient) {
    console.log(`Encounter ${encounter.id} is not an inpatient encounter`);
    return false;
  }

  const patientRef = encounter.subject;
  if (!patientRef?.reference?.startsWith('Patient/')) {
    console.log(`No patient reference in Encounter ${encounter.id}`);
    return false;
  }

  const patient = await medplum.readReference(patientRef as { reference: string }) as Patient;
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS`);
    return false;
  }

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';
  const hospitalPhone = event.secrets['HOSPITAL_PHONE']?.valueString || '';

  let message = `Dear ${patientName}, you have been successfully discharged from ${hospitalName}. Thank you for choosing us for your healthcare needs. We wish you a speedy recovery.`;

  if (hospitalPhone) {
    message += ` For follow-up or enquiries, call ${hospitalPhone}.`;
  }

  const secrets = getTermiiSecrets(event.secrets);
  const formattedPhone = formatNigerianPhone(phone);

  await sendSMS(secrets, {
    to: formattedPhone,
    sms: message,
    channel: 'dnd',
  });

  console.log(`Discharge notification sent to patient ${patient.id} for encounter ${encounter.id}`);
  return true;
}
