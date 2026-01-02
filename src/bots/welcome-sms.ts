// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

export async function handler(_medplum: MedplumClient, event: BotEvent<Patient>): Promise<boolean> {
  const patient = event.input;

  if (!patient || patient.resourceType !== 'Patient') {
    throw new Error('Expected Patient resource as input');
  }

  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;
  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS`);
    return false;
  }

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';

  const message = `Welcome ${patientName}! You have been successfully registered at ${hospitalName}. Your patient ID is ${patient.id}. Please keep this for your records.`;

  const secrets = getTermiiSecrets(event.secrets);
  const formattedPhone = formatNigerianPhone(phone);

  await sendSMS(secrets, {
    to: formattedPhone,
    sms: message,
    channel: 'dnd',
  });

  console.log(`Welcome SMS sent to patient ${patient.id}`);
  return true;
}
