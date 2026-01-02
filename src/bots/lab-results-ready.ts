// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { DiagnosticReport, Patient } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

export async function handler(medplum: MedplumClient, event: BotEvent<DiagnosticReport>): Promise<boolean> {
  const report = event.input;

  if (!report || report.resourceType !== 'DiagnosticReport') {
    throw new Error('Expected DiagnosticReport resource as input');
  }

  if (report.status !== 'final') {
    console.log(`DiagnosticReport ${report.id} status is ${report.status}, not final`);
    return false;
  }

  const patientRef = report.subject;
  if (!patientRef?.reference?.startsWith('Patient/')) {
    console.log(`No patient reference in DiagnosticReport ${report.id}`);
    return false;
  }

  const patient = await medplum.readReference(patientRef as { reference: string }) as Patient;
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS`);
    return false;
  }

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const testName = report.code?.text || report.code?.coding?.[0]?.display || 'laboratory test';
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';
  const hospitalPhone = event.secrets['HOSPITAL_PHONE']?.valueString || '';

  let message = `Dear ${patientName}, your ${testName} results are now ready at ${hospitalName}. Please visit the hospital or contact us to collect your results.`;

  if (hospitalPhone) {
    message += ` Call ${hospitalPhone} for enquiries.`;
  }

  const secrets = getTermiiSecrets(event.secrets);
  const formattedPhone = formatNigerianPhone(phone);

  await sendSMS(secrets, {
    to: formattedPhone,
    sms: message,
    channel: 'dnd',
  });

  console.log(`Lab results notification sent to patient ${patient.id} for report ${report.id}`);
  return true;
}
