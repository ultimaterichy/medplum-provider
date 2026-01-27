// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Binary, Condition, DocumentReference, Encounter, MedicationRequest, Patient, Practitioner } from '@medplum/fhirtypes';
import { formatNigerianPhone, getTermiiSecrets, sendSMS } from './termii-client';

interface TelemedicineSummaryInput {
  readonly encounterId: string;
  readonly sendSms?: boolean;
  readonly sendEmail?: boolean;
}

export async function handler(
  medplum: MedplumClient,
  event: BotEvent<TelemedicineSummaryInput>
): Promise<DocumentReference> {
  const { encounterId, sendSms = true } = event.input;

  const encounter = await medplum.readResource('Encounter', encounterId);

  if (!isTelemedicineEncounter(encounter)) {
    throw new Error(`Encounter ${encounterId} is not a telemedicine encounter`);
  }

  const patient = encounter.subject?.reference
    ? ((await medplum.readReference({ reference: encounter.subject.reference })) as Patient)
    : null;

  if (!patient) {
    throw new Error(`No patient found for encounter ${encounterId}`);
  }

  const practitioner = await getPractitioner(medplum, encounter);
  const diagnoses = await getDiagnoses(medplum, encounter);
  const prescriptions = await getPrescriptions(medplum, encounter);

  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Hospital';
  const hospitalAddress = event.secrets['HOSPITAL_ADDRESS']?.valueString || '';
  const hospitalPhone = event.secrets['HOSPITAL_PHONE']?.valueString || '';

  const docRef = await generateSummaryPdf(
    medplum,
    encounter,
    patient,
    practitioner,
    diagnoses,
    prescriptions,
    hospitalName,
    hospitalAddress,
    hospitalPhone
  );

  if (sendSms) {
    await sendSummaryNotification(medplum, event, patient, docRef);
  }

  console.log(`Telemedicine summary generated for encounter ${encounterId}: ${docRef.id}`);
  return docRef;
}

function isTelemedicineEncounter(encounter: Encounter): boolean {
  if (encounter.class?.code === 'VR' || encounter.class?.display?.toLowerCase().includes('virtual')) {
    return true;
  }

  const serviceType = encounter.serviceType?.coding?.[0];
  if (serviceType?.code === 'telemedicine' || serviceType?.display?.toLowerCase().includes('telemedicine')) {
    return true;
  }

  return false;
}

async function getPractitioner(medplum: MedplumClient, encounter: Encounter): Promise<Practitioner | null> {
  const practitionerRef = encounter.participant?.find((p) =>
    p.individual?.reference?.startsWith('Practitioner/')
  )?.individual;

  if (!practitionerRef?.reference) {
    return null;
  }

  try {
    return (await medplum.readReference({ reference: practitionerRef.reference })) as Practitioner;
  } catch {
    return null;
  }
}

async function getDiagnoses(medplum: MedplumClient, encounter: Encounter): Promise<Condition[]> {
  const conditions: Condition[] = [];

  for (const diagnosis of encounter.diagnosis || []) {
    if (diagnosis.condition?.reference) {
      try {
        const condition = (await medplum.readReference({ reference: diagnosis.condition.reference })) as Condition;
        conditions.push(condition);
      } catch {
        // Condition not found, skip
      }
    }
  }

  return conditions;
}

async function getPrescriptions(medplum: MedplumClient, encounter: Encounter): Promise<MedicationRequest[]> {
  const prescriptions = await medplum.searchResources('MedicationRequest', {
    encounter: `Encounter/${encounter.id}`,
    _count: '50',
  });

  return prescriptions;
}

async function generateSummaryPdf(
  medplum: MedplumClient,
  encounter: Encounter,
  patient: Patient,
  practitioner: Practitioner | null,
  diagnoses: Condition[],
  prescriptions: MedicationRequest[],
  hospitalName: string,
  hospitalAddress: string,
  hospitalPhone: string
): Promise<DocumentReference> {
  const patientName = formatPatientName(patient);
  const practitionerName = practitioner
    ? `Dr. ${practitioner.name?.[0]?.family || practitioner.name?.[0]?.given?.[0] || 'Unknown'}`
    : 'Attending Physician';

  const visitDate = encounter.period?.start
    ? new Date(encounter.period.start).toLocaleDateString('en-NG', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'N/A';

  const visitTime = encounter.period?.start
    ? new Date(encounter.period.start).toLocaleTimeString('en-NG', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const duration = calculateDuration(encounter);

  const diagnosisList = diagnoses.map((d, i) => ({
    text: `${i + 1}. ${d.code?.text || d.code?.coding?.[0]?.display || 'Diagnosis recorded'}`,
    margin: [0, 2, 0, 2] as [number, number, number, number],
  }));

  const prescriptionList = prescriptions.map((rx, i) => {
    const medName = rx.medicationCodeableConcept?.text || rx.medicationCodeableConcept?.coding?.[0]?.display || 'Medication';
    const dosage = rx.dosageInstruction?.[0]?.text || '';
    return {
      text: `${i + 1}. ${medName}${dosage ? ` - ${dosage}` : ''}`,
      margin: [0, 2, 0, 2] as [number, number, number, number],
    };
  });

  const docDefinition = {
    content: [
      { text: hospitalName, style: 'header', alignment: 'center' },
      { text: hospitalAddress, style: 'subheader', alignment: 'center' },
      { text: `Tel: ${hospitalPhone}`, style: 'subheader', alignment: 'center' },
      { text: '\n' },
      { text: 'TELEMEDICINE VISIT SUMMARY', style: 'title', alignment: 'center' },
      { text: '\n' },

      { text: 'Patient Information', style: 'sectionHeader' },
      { text: `Name: ${patientName}`, style: 'info' },
      { text: `Patient ID: ${patient.id || 'N/A'}`, style: 'info' },
      { text: '\n' },

      { text: 'Visit Details', style: 'sectionHeader' },
      { text: `Date: ${visitDate}`, style: 'info' },
      { text: `Time: ${visitTime}`, style: 'info' },
      { text: `Duration: ${duration}`, style: 'info' },
      { text: `Provider: ${practitionerName}`, style: 'info' },
      { text: `Visit Type: Video Consultation`, style: 'info' },
      { text: '\n' },

      { text: 'Assessment', style: 'sectionHeader' },
      ...(diagnosisList.length > 0 ? diagnosisList : [{ text: 'No diagnosis recorded', style: 'info' }]),
      { text: '\n' },

      { text: 'Prescribed Medications', style: 'sectionHeader' },
      ...(prescriptionList.length > 0 ? prescriptionList : [{ text: 'No medications prescribed', style: 'info' }]),
      { text: '\n' },

      { text: 'Follow-up Instructions', style: 'sectionHeader' },
      { text: '• Take all prescribed medications as directed', style: 'instruction' },
      { text: '• Contact us immediately if symptoms worsen', style: 'instruction' },
      { text: '• Schedule a follow-up appointment if recommended', style: 'instruction' },
      { text: '• Keep this summary for your records', style: 'instruction' },
      { text: '\n' },

      { text: 'Contact Information', style: 'sectionHeader' },
      { text: `For questions or concerns, please call: ${hospitalPhone}`, style: 'info' },
      { text: '\n\n' },

      { text: 'This summary is generated from your telemedicine consultation.', style: 'footer', alignment: 'center' },
      { text: `Generated on: ${new Date().toLocaleString('en-NG')}`, style: 'footer', alignment: 'center' },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 10, color: 'gray' },
      title: { fontSize: 14, bold: true },
      sectionHeader: { fontSize: 12, bold: true, margin: [0, 10, 0, 5] as [number, number, number, number] },
      info: { fontSize: 10, margin: [0, 2, 0, 2] as [number, number, number, number] },
      instruction: { fontSize: 10, margin: [10, 2, 0, 2] as [number, number, number, number] },
      footer: { fontSize: 8, color: 'gray' },
    },
  };

  const binary = await medplum.createPdf({ docDefinition });
  return createDocumentReference(medplum, binary, patient, encounter);
}

function formatPatientName(patient: Patient): string {
  if (!patient.name?.[0]) {
    return 'Unknown Patient';
  }
  const name = patient.name[0];
  return `${name.given?.join(' ') || ''} ${name.family || ''}`.trim();
}

function calculateDuration(encounter: Encounter): string {
  if (!encounter.period?.start || !encounter.period?.end) {
    return 'N/A';
  }

  const start = new Date(encounter.period.start);
  const end = new Date(encounter.period.end);
  const durationMs = end.getTime() - start.getTime();
  const minutes = Math.round(durationMs / (1000 * 60));

  if (minutes < 60) {
    return `${minutes} minutes`;
  }

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

async function createDocumentReference(
  medplum: MedplumClient,
  binary: Binary,
  patient: Patient,
  encounter: Encounter
): Promise<DocumentReference> {
  return medplum.createResource<DocumentReference>({
    resourceType: 'DocumentReference',
    status: 'current',
    type: {
      coding: [
        {
          system: 'http://loinc.org',
          code: '34117-2',
          display: 'History and physical note',
        },
      ],
      text: 'Telemedicine Visit Summary',
    },
    subject: { reference: `Patient/${patient.id}` },
    context: {
      encounter: [{ reference: `Encounter/${encounter.id}` }],
    },
    date: new Date().toISOString(),
    description: `Telemedicine Visit Summary - ${encounter.id}`,
    content: [
      {
        attachment: {
          contentType: 'application/pdf',
          url: binary.url,
          title: 'Telemedicine Visit Summary.pdf',
        },
      },
    ],
  });
}

async function sendSummaryNotification(
  medplum: MedplumClient,
  event: BotEvent<TelemedicineSummaryInput>,
  patient: Patient,
  docRef: DocumentReference
): Promise<void> {
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  if (!phone) {
    console.log(`No phone number for patient ${patient.id}, skipping SMS notification`);
    return;
  }

  const patientName = patient.name?.[0]?.given?.[0] || 'Patient';
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Our Hospital';
  const portalUrl = event.secrets['PATIENT_PORTAL_URL']?.valueString;

  let message = `Dear ${patientName}, thank you for your video consultation with ${hospitalName}. `;
  message += `Your visit summary is ready.`;

  if (portalUrl) {
    message += ` View it at: ${portalUrl}/documents/${docRef.id}`;
  } else {
    message += ` Please contact us if you have any questions.`;
  }

  try {
    const secrets = getTermiiSecrets(event.secrets);
    const formattedPhone = formatNigerianPhone(phone);

    await sendSMS(secrets, {
      to: formattedPhone,
      sms: message,
      channel: 'dnd',
    });

    console.log(`Summary notification sent to patient ${patient.id}`);
  } catch (error) {
    console.error(`Failed to send SMS notification to patient ${patient.id}:`, error);
  }
}
