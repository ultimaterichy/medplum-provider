// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Encounter, Observation, Patient, Practitioner } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

interface CriticalRange {
  readonly code: string;
  readonly display: string;
  readonly low?: number;
  readonly high?: number;
  readonly unit: string;
}

const CRITICAL_RANGES: CriticalRange[] = [
  { code: '2339-0', display: 'Blood Glucose', low: 50, high: 400, unit: 'mg/dL' },
  { code: '6299-2', display: 'Blood Urea Nitrogen', high: 100, unit: 'mg/dL' },
  { code: '2160-0', display: 'Creatinine', high: 10, unit: 'mg/dL' },
  { code: '2951-2', display: 'Sodium', low: 120, high: 160, unit: 'mmol/L' },
  { code: '2823-3', display: 'Potassium', low: 2.5, high: 6.5, unit: 'mmol/L' },
  { code: '718-7', display: 'Hemoglobin', low: 7, unit: 'g/dL' },
  { code: '777-3', display: 'Platelet Count', low: 50000, unit: '/uL' },
  { code: '26464-8', display: 'WBC', low: 2000, high: 30000, unit: '/uL' },
  { code: '2532-0', display: 'LDH', high: 1000, unit: 'U/L' },
  { code: '1920-8', display: 'AST', high: 500, unit: 'U/L' },
  { code: '1742-6', display: 'ALT', high: 500, unit: 'U/L' },
  { code: '1975-2', display: 'Total Bilirubin', high: 15, unit: 'mg/dL' },
];

export async function handler(medplum: MedplumClient, event: BotEvent<Observation>): Promise<boolean> {
  const observation = event.input;

  if (!observation || observation.resourceType !== 'Observation') {
    throw new Error('Expected Observation resource as input');
  }

  if (observation.status !== 'final') {
    console.log(`Observation ${observation.id} status is ${observation.status}, not final`);
    return false;
  }

  const loincCode = observation.code?.coding?.find((c) => c.system === 'http://loinc.org')?.code;
  if (!loincCode) {
    console.log(`Observation ${observation.id} has no LOINC code`);
    return false;
  }

  const criticalRange = CRITICAL_RANGES.find((r) => r.code === loincCode);
  if (!criticalRange) {
    return false;
  }

  const value = observation.valueQuantity?.value;
  if (value === undefined) {
    console.log(`Observation ${observation.id} has no numeric value`);
    return false;
  }

  const isCriticalLow = criticalRange.low !== undefined && value < criticalRange.low;
  const isCriticalHigh = criticalRange.high !== undefined && value > criticalRange.high;

  if (!isCriticalLow && !isCriticalHigh) {
    return false;
  }

  const criticalType = isCriticalLow ? 'LOW' : 'HIGH';
  console.log(`CRITICAL ${criticalType}: ${criticalRange.display} = ${value} ${criticalRange.unit}`);

  const patientRef = observation.subject;
  if (!patientRef?.reference?.startsWith('Patient/')) {
    console.log(`Observation ${observation.id} has no patient reference`);
    return false;
  }

  const patient = (await medplum.readReference(patientRef as { reference: string })) as Patient;
  const patientName = patient.name?.[0]
    ? `${patient.name[0].given?.join(' ') || ''} ${patient.name[0].family || ''}`.trim()
    : 'Unknown Patient';

  const practitioners = await getResponsiblePractitioners(medplum, observation);

  if (practitioners.length === 0) {
    console.log('No practitioners to notify');
    return false;
  }

  const secrets = getTermiiSecrets(event.secrets);
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Hospital';

  let notificationsSent = 0;

  for (const practitioner of practitioners) {
    const phone = practitioner.telecom?.find((t) => t.system === 'phone')?.value;
    if (!phone) {
      console.log(`Practitioner ${practitioner.id} has no phone number`);
      continue;
    }

    const practitionerName = practitioner.name?.[0]?.given?.[0] || 'Doctor';

    const message =
      `CRITICAL ALERT - ${hospitalName}\n` +
      `Patient: ${patientName}\n` +
      `${criticalRange.display}: ${value} ${criticalRange.unit} (${criticalType})\n` +
      `Normal: ${formatRange(criticalRange)}\n` +
      `Please review immediately.`;

    try {
      await sendSMS(secrets, {
        to: formatNigerianPhone(phone),
        sms: message,
        channel: 'dnd',
      });
      console.log(`Critical alert sent to ${practitionerName} for patient ${patientName}`);
      notificationsSent++;
    } catch (error) {
      console.error(`Failed to send alert to ${practitionerName}:`, error);
    }
  }

  return notificationsSent > 0;
}

async function getResponsiblePractitioners(
  medplum: MedplumClient,
  observation: Observation
): Promise<Practitioner[]> {
  const practitioners: Practitioner[] = [];

  if (observation.performer) {
    for (const performerRef of observation.performer) {
      if (performerRef.reference?.startsWith('Practitioner/')) {
        try {
          const practitioner = (await medplum.readReference(performerRef as { reference: string })) as Practitioner;
          practitioners.push(practitioner);
        } catch {
          console.log(`Could not read practitioner ${performerRef.reference}`);
        }
      }
    }
  }

  if (practitioners.length === 0 && observation.encounter?.reference) {
    try {
      const encounter = (await medplum.readReference(observation.encounter as { reference: string })) as Encounter;
      if (encounter.participant) {
        for (const participant of encounter.participant) {
          if (participant.individual?.reference?.startsWith('Practitioner/')) {
            try {
              const practitioner = (await medplum.readReference(
                participant.individual as { reference: string }
              )) as Practitioner;
              practitioners.push(practitioner);
            } catch {
              console.log(`Could not read practitioner ${participant.individual?.reference}`);
            }
          }
        }
      }
    } catch {
      console.log(`Could not read encounter ${observation.encounter.reference}`);
    }
  }

  return practitioners;
}

function formatRange(range: CriticalRange): string {
  if (range.low !== undefined && range.high !== undefined) {
    return `${range.low}-${range.high} ${range.unit}`;
  }
  if (range.low !== undefined) {
    return `>${range.low} ${range.unit}`;
  }
  if (range.high !== undefined) {
    return `<${range.high} ${range.unit}`;
  }
  return range.unit;
}
