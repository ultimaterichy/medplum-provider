// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Binary, DocumentReference, Observation, Patient, Practitioner } from '@medplum/fhirtypes';

interface GenerateReceiptInput {
  readonly action: 'generate-receipt';
  readonly invoiceId: string;
}

interface GenerateDischargeSummaryInput {
  readonly action: 'generate-discharge-summary';
  readonly encounterId: string;
}

interface GenerateLabReportInput {
  readonly action: 'generate-lab-report';
  readonly diagnosticReportId: string;
}

interface GenerateReferralLetterInput {
  readonly action: 'generate-referral-letter';
  readonly serviceRequestId: string;
}

type BotInput = GenerateReceiptInput | GenerateDischargeSummaryInput | GenerateLabReportInput | GenerateReferralLetterInput;

export async function handler(medplum: MedplumClient, event: BotEvent<BotInput>): Promise<DocumentReference> {
  const input = event.input;
  const hospitalName = event.secrets['HOSPITAL_NAME']?.valueString || 'Hospital';
  const hospitalAddress = event.secrets['HOSPITAL_ADDRESS']?.valueString || '';
  const hospitalPhone = event.secrets['HOSPITAL_PHONE']?.valueString || '';

  switch (input.action) {
    case 'generate-receipt':
      return generateReceipt(medplum, input.invoiceId, hospitalName, hospitalAddress, hospitalPhone);
    case 'generate-discharge-summary':
      return generateDischargeSummary(medplum, input.encounterId, hospitalName, hospitalAddress, hospitalPhone);
    case 'generate-lab-report':
      return generateLabReport(medplum, input.diagnosticReportId, hospitalName, hospitalAddress, hospitalPhone);
    case 'generate-referral-letter':
      return generateReferralLetter(medplum, input.serviceRequestId, hospitalName, hospitalAddress, hospitalPhone);
    default:
      throw new Error(`Unknown action: ${(input as { action: string }).action}`);
  }
}

async function generateReceipt(
  medplum: MedplumClient,
  invoiceId: string,
  hospitalName: string,
  hospitalAddress: string,
  hospitalPhone: string
): Promise<DocumentReference> {
  const invoice = await medplum.readResource('Invoice', invoiceId);
  const patient = invoice.subject?.reference
    ? ((await medplum.readReference({ reference: invoice.subject.reference })) as Patient)
    : null;

  const patientName = patient?.name?.[0]
    ? `${patient.name[0].given?.join(' ') || ''} ${patient.name[0].family || ''}`.trim()
    : 'Unknown Patient';

  const lineItems = (invoice.lineItem || []).map((item, index) => ({
    text: `${index + 1}. ${item.chargeItemCodeableConcept?.text || 'Service'} - ₦${(item.priceComponent?.[0]?.amount?.value || 0).toLocaleString()}`,
    margin: [0, 2, 0, 2] as [number, number, number, number],
  }));

  const docDefinition = {
    content: [
      { text: hospitalName, style: 'header', alignment: 'center' },
      { text: hospitalAddress, style: 'subheader', alignment: 'center' },
      { text: `Tel: ${hospitalPhone}`, style: 'subheader', alignment: 'center' },
      { text: '\n' },
      { text: 'PAYMENT RECEIPT', style: 'title', alignment: 'center' },
      { text: '\n' },
      { text: `Receipt No: ${invoice.identifier?.[0]?.value || invoice.id}`, style: 'info' },
      { text: `Date: ${new Date().toLocaleDateString('en-NG')}`, style: 'info' },
      { text: `Patient: ${patientName}`, style: 'info' },
      { text: '\n' },
      { text: 'Services:', style: 'sectionHeader' },
      ...lineItems,
      { text: '\n' },
      { text: `Total Amount: ₦${(invoice.totalNet?.value || 0).toLocaleString()}`, style: 'total', bold: true },
      { text: `Status: ${invoice.status === 'balanced' ? 'PAID' : 'PENDING'}`, style: 'status' },
      { text: '\n\n' },
      { text: 'Thank you for choosing our services.', alignment: 'center', italics: true },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 10, color: 'gray' },
      title: { fontSize: 14, bold: true },
      info: { fontSize: 10, margin: [0, 2, 0, 2] as [number, number, number, number] },
      sectionHeader: { fontSize: 12, bold: true, margin: [0, 10, 0, 5] as [number, number, number, number] },
      total: { fontSize: 12, margin: [0, 10, 0, 0] as [number, number, number, number] },
      status: { fontSize: 10 },
    },
  };

  const binary = await medplum.createPdf({ docDefinition });
  return createDocumentReference(medplum, binary, patient, 'Receipt', `Payment Receipt - ${invoice.id}`);
}

async function generateDischargeSummary(
  medplum: MedplumClient,
  encounterId: string,
  hospitalName: string,
  hospitalAddress: string,
  hospitalPhone: string
): Promise<DocumentReference> {
  const encounter = await medplum.readResource('Encounter', encounterId);
  const patient = encounter.subject?.reference
    ? ((await medplum.readReference({ reference: encounter.subject.reference })) as Patient)
    : null;

  const patientName = patient?.name?.[0]
    ? `${patient.name[0].given?.join(' ') || ''} ${patient.name[0].family || ''}`.trim()
    : 'Unknown Patient';

  const admissionDate = encounter.period?.start ? new Date(encounter.period.start).toLocaleDateString('en-NG') : 'N/A';
  const dischargeDate = encounter.period?.end ? new Date(encounter.period.end).toLocaleDateString('en-NG') : 'N/A';

  const docDefinition = {
    content: [
      { text: hospitalName, style: 'header', alignment: 'center' },
      { text: hospitalAddress, style: 'subheader', alignment: 'center' },
      { text: `Tel: ${hospitalPhone}`, style: 'subheader', alignment: 'center' },
      { text: '\n' },
      { text: 'DISCHARGE SUMMARY', style: 'title', alignment: 'center' },
      { text: '\n' },
      { text: 'Patient Information', style: 'sectionHeader' },
      { text: `Name: ${patientName}`, style: 'info' },
      { text: `Patient ID: ${patient?.id || 'N/A'}`, style: 'info' },
      { text: '\n' },
      { text: 'Admission Details', style: 'sectionHeader' },
      { text: `Admission Date: ${admissionDate}`, style: 'info' },
      { text: `Discharge Date: ${dischargeDate}`, style: 'info' },
      { text: `Encounter Type: ${encounter.class?.display || encounter.class?.code || 'N/A'}`, style: 'info' },
      { text: '\n' },
      { text: 'Diagnosis', style: 'sectionHeader' },
      {
        text: encounter.diagnosis?.map((d) => d.condition?.display || 'Diagnosis recorded').join(', ') || 'See clinical notes',
        style: 'info',
      },
      { text: '\n' },
      { text: 'Discharge Instructions', style: 'sectionHeader' },
      { text: 'Please follow up with your physician as scheduled.', style: 'info' },
      { text: 'Take all prescribed medications as directed.', style: 'info' },
      { text: 'Contact the hospital immediately if symptoms worsen.', style: 'info' },
      { text: '\n\n' },
      { text: `Generated on: ${new Date().toLocaleString('en-NG')}`, style: 'footer', alignment: 'right' },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 10, color: 'gray' },
      title: { fontSize: 14, bold: true },
      sectionHeader: { fontSize: 12, bold: true, margin: [0, 10, 0, 5] as [number, number, number, number] },
      info: { fontSize: 10, margin: [0, 2, 0, 2] as [number, number, number, number] },
      footer: { fontSize: 8, color: 'gray' },
    },
  };

  const binary = await medplum.createPdf({ docDefinition });
  return createDocumentReference(medplum, binary, patient, 'Discharge Summary', `Discharge Summary - ${encounterId}`);
}

async function generateLabReport(
  medplum: MedplumClient,
  diagnosticReportId: string,
  hospitalName: string,
  hospitalAddress: string,
  hospitalPhone: string
): Promise<DocumentReference> {
  const report = await medplum.readResource('DiagnosticReport', diagnosticReportId);
  const patient = report.subject?.reference
    ? ((await medplum.readReference({ reference: report.subject.reference })) as Patient)
    : null;

  const patientName = patient?.name?.[0]
    ? `${patient.name[0].given?.join(' ') || ''} ${patient.name[0].family || ''}`.trim()
    : 'Unknown Patient';

  const observations: Observation[] = [];
  for (const resultRef of report.result || []) {
    if (resultRef.reference) {
      const obs = (await medplum.readReference({ reference: resultRef.reference })) as Observation;
      observations.push(obs);
    }
  }

  const resultRows = observations.map((obs) => [
    obs.code?.text || obs.code?.coding?.[0]?.display || 'Test',
    formatObservationValue(obs),
    obs.referenceRange?.[0]?.text || '-',
  ]);

  const docDefinition = {
    content: [
      { text: hospitalName, style: 'header', alignment: 'center' },
      { text: hospitalAddress, style: 'subheader', alignment: 'center' },
      { text: `Tel: ${hospitalPhone}`, style: 'subheader', alignment: 'center' },
      { text: '\n' },
      { text: 'LABORATORY REPORT', style: 'title', alignment: 'center' },
      { text: '\n' },
      { text: `Report ID: ${report.id}`, style: 'info' },
      { text: `Patient: ${patientName}`, style: 'info' },
      { text: `Test: ${report.code?.text || report.code?.coding?.[0]?.display || 'Laboratory Test'}`, style: 'info' },
      { text: `Date: ${report.effectiveDateTime ? new Date(report.effectiveDateTime).toLocaleDateString('en-NG') : 'N/A'}`, style: 'info' },
      { text: `Status: ${report.status}`, style: 'info' },
      { text: '\n' },
      {
        table: {
          headerRows: 1,
          widths: ['*', 'auto', 'auto'],
          body: [['Test', 'Result', 'Reference Range'], ...resultRows],
        },
        layout: 'lightHorizontalLines',
      },
      { text: '\n' },
      { text: report.conclusion || '', style: 'conclusion' },
      { text: '\n\n' },
      { text: `Generated on: ${new Date().toLocaleString('en-NG')}`, style: 'footer', alignment: 'right' },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 10, color: 'gray' },
      title: { fontSize: 14, bold: true },
      info: { fontSize: 10, margin: [0, 2, 0, 2] as [number, number, number, number] },
      conclusion: { fontSize: 10, italics: true },
      footer: { fontSize: 8, color: 'gray' },
    },
  };

  const binary = await medplum.createPdf({ docDefinition });
  return createDocumentReference(medplum, binary, patient, 'Laboratory Report', `Lab Report - ${diagnosticReportId}`);
}

async function generateReferralLetter(
  medplum: MedplumClient,
  serviceRequestId: string,
  hospitalName: string,
  hospitalAddress: string,
  hospitalPhone: string
): Promise<DocumentReference> {
  const serviceRequest = await medplum.readResource('ServiceRequest', serviceRequestId);
  const patient = serviceRequest.subject?.reference
    ? ((await medplum.readReference({ reference: serviceRequest.subject.reference })) as Patient)
    : null;

  const patientName = patient?.name?.[0]
    ? `${patient.name[0].given?.join(' ') || ''} ${patient.name[0].family || ''}`.trim()
    : 'Unknown Patient';

  let requesterName = 'Attending Physician';
  if (serviceRequest.requester?.reference) {
    const requester = (await medplum.readReference({ reference: serviceRequest.requester.reference })) as Practitioner;
    requesterName = requester.name?.[0]
      ? `Dr. ${requester.name[0].given?.join(' ') || ''} ${requester.name[0].family || ''}`.trim()
      : requesterName;
  }

  const docDefinition = {
    content: [
      { text: hospitalName, style: 'header', alignment: 'center' },
      { text: hospitalAddress, style: 'subheader', alignment: 'center' },
      { text: `Tel: ${hospitalPhone}`, style: 'subheader', alignment: 'center' },
      { text: '\n' },
      { text: 'REFERRAL LETTER', style: 'title', alignment: 'center' },
      { text: '\n' },
      { text: `Date: ${new Date().toLocaleDateString('en-NG')}`, style: 'info' },
      { text: '\n' },
      { text: 'To Whom It May Concern,', style: 'salutation' },
      { text: '\n' },
      {
        text: `I am writing to refer ${patientName} for ${serviceRequest.code?.text || serviceRequest.code?.coding?.[0]?.display || 'further evaluation and management'}.`,
        style: 'body',
      },
      { text: '\n' },
      { text: 'Clinical Summary:', style: 'sectionHeader' },
      { text: serviceRequest.note?.[0]?.text || 'Please see attached clinical documentation.', style: 'body' },
      { text: '\n' },
      { text: 'Reason for Referral:', style: 'sectionHeader' },
      {
        text: serviceRequest.reasonCode?.[0]?.text || serviceRequest.reasonCode?.[0]?.coding?.[0]?.display || 'Specialist consultation required.',
        style: 'body',
      },
      { text: '\n' },
      { text: `Priority: ${serviceRequest.priority || 'routine'}`, style: 'info' },
      { text: '\n\n' },
      { text: 'Thank you for your kind attention to this patient.', style: 'body' },
      { text: '\n\n' },
      { text: 'Yours sincerely,', style: 'closing' },
      { text: '\n\n' },
      { text: requesterName, style: 'signature' },
      { text: hospitalName, style: 'info' },
    ],
    styles: {
      header: { fontSize: 18, bold: true },
      subheader: { fontSize: 10, color: 'gray' },
      title: { fontSize: 14, bold: true },
      salutation: { fontSize: 11 },
      body: { fontSize: 11, margin: [0, 5, 0, 5] as [number, number, number, number] },
      sectionHeader: { fontSize: 11, bold: true, margin: [0, 10, 0, 5] as [number, number, number, number] },
      info: { fontSize: 10 },
      closing: { fontSize: 11 },
      signature: { fontSize: 11, bold: true },
    },
  };

  const binary = await medplum.createPdf({ docDefinition });
  return createDocumentReference(medplum, binary, patient, 'Referral Letter', `Referral - ${serviceRequestId}`);
}

async function createDocumentReference(
  medplum: MedplumClient,
  binary: Binary,
  patient: Patient | null,
  docType: string,
  description: string
): Promise<DocumentReference> {
  return medplum.createResource<DocumentReference>({
    resourceType: 'DocumentReference',
    status: 'current',
    type: {
      coding: [
        {
          system: 'http://loinc.org',
          code: getLoincCodeForDocType(docType),
          display: docType,
        },
      ],
      text: docType,
    },
    subject: patient ? { reference: `Patient/${patient.id}` } : undefined,
    date: new Date().toISOString(),
    description,
    content: [
      {
        attachment: {
          contentType: 'application/pdf',
          url: binary.url,
          title: `${docType}.pdf`,
        },
      },
    ],
  });
}

function getLoincCodeForDocType(docType: string): string {
  const codes: Record<string, string> = {
    Receipt: '64996-6',
    'Discharge Summary': '18842-5',
    'Laboratory Report': '11502-2',
    'Referral Letter': '57133-1',
  };
  return codes[docType] || '11506-3';
}

function formatObservationValue(obs: Observation): string {
  if (obs.valueQuantity) {
    return `${obs.valueQuantity.value} ${obs.valueQuantity.unit || ''}`;
  }
  if (obs.valueString) {
    return obs.valueString;
  }
  if (obs.valueCodeableConcept) {
    return obs.valueCodeableConcept.text || obs.valueCodeableConcept.coding?.[0]?.display || '';
  }
  return '-';
}
