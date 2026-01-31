// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  NumberInput,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName } from '@medplum/core';
import type {
  MedicationDispense,
  MedicationRequest,
  Patient,
  Practitioner,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconPill, IconPrinter } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';

export interface PrescriptionWithDetails {
  prescription: MedicationRequest;
  patient?: Patient;
  prescriber?: Practitioner;
  dispense?: MedicationDispense;
}

export interface DispensingFormProps {
  /** The prescription to dispense */
  readonly prescription: PrescriptionWithDetails;
  /** Callback when dispensing is complete */
  readonly onSuccess?: () => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

export function DispensingForm(props: DispensingFormProps): JSX.Element {
  const { prescription, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [quantityToDispense, setQuantityToDispense] = useState<number>(
    prescription.prescription.dispenseRequest?.quantity?.value || 0
  );
  const [unit, setUnit] = useState(prescription.prescription.dispenseRequest?.quantity?.unit || 'units');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [patientInstructions, setPatientInstructions] = useState(
    prescription.prescription.dosageInstruction?.[0]?.patientInstruction || ''
  );
  const [counselingProvided, setCounselingProvided] = useState(false);
  const [notes, setNotes] = useState('');

  const handleDispense = useCallback(async () => {
    if (quantityToDispense <= 0) {
      notifications.show({
        title: 'Invalid Quantity',
        message: 'Please enter a valid quantity to dispense',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();

      // Create MedicationDispense
      const dispense: MedicationDispense = {
        resourceType: 'MedicationDispense',
        status: 'completed',
        medicationCodeableConcept: prescription.prescription.medicationCodeableConcept,
        medicationReference: prescription.prescription.medicationReference,
        subject: prescription.patient ? createReference(prescription.patient) : undefined,
        performer: profile
          ? [
              {
                actor: createReference(profile as Practitioner),
              },
            ]
          : undefined,
        authorizingPrescription: [createReference(prescription.prescription)],
        quantity: {
          value: quantityToDispense,
          unit: unit,
        },
        whenPrepared: now,
        whenHandedOver: now,
        dosageInstruction: prescription.prescription.dosageInstruction,
        note: notes ? [{ text: notes }] : undefined,
        extension: [
          ...(batchNumber ? [{ url: FHIR_EXTENSIONS.BATCH_NUMBER, valueString: batchNumber }] : []),
          ...(expiryDate ? [{ url: FHIR_EXTENSIONS.EXPIRY_DATE, valueDate: expiryDate }] : []),
          { url: FHIR_EXTENSIONS.COUNSELING_PROVIDED, valueBoolean: counselingProvided },
        ],
      };

      await medplum.createResource(dispense);

      // Update the MedicationRequest status
      await medplum.updateResource({
        ...prescription.prescription,
        status: 'completed',
      });

      notifications.show({
        title: 'Medication Dispensed',
        message: `${quantityToDispense} ${unit} dispensed successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [prescription, quantityToDispense, unit, batchNumber, expiryDate, patientInstructions, counselingProvided, notes, medplum, onSuccess]);

  const handlePrintLabel = useCallback(() => {
    const patientName = prescription.patient?.name?.[0]
      ? formatHumanName(prescription.patient.name[0])
      : 'Unknown Patient';
    const mrn =
      prescription.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
      prescription.patient?.id?.slice(0, 8) ||
      '';
    const medicationName = getMedicationName(prescription.prescription);
    const medicationDetails = getMedicationDetails(prescription.prescription);
    const instructions = patientInstructions || prescription.prescription.dosageInstruction?.[0]?.text || '';
    const prescriber = prescription.prescriber?.name?.[0]
      ? formatHumanName(prescription.prescriber.name[0])
      : '';
    const today = new Date().toLocaleDateString('en-NG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });

    const labelHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Medication Label - ${patientName}</title>
        <style>
          @page {
            size: 4in 2in;
            margin: 0;
          }
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            font-family: Arial, sans-serif;
            font-size: 11px;
            padding: 8px;
            width: 4in;
            height: 2in;
          }
          .label-container {
            border: 2px solid #000;
            padding: 6px;
            height: 100%;
            display: flex;
            flex-direction: column;
          }
          .header {
            text-align: center;
            border-bottom: 1px solid #000;
            padding-bottom: 4px;
            margin-bottom: 4px;
          }
          .pharmacy-name {
            font-weight: bold;
            font-size: 12px;
          }
          .patient-row {
            display: flex;
            justify-content: space-between;
            border-bottom: 1px dashed #ccc;
            padding: 3px 0;
          }
          .medication-name {
            font-weight: bold;
            font-size: 14px;
            text-align: center;
            padding: 6px 0;
            background: #f0f0f0;
            margin: 4px 0;
          }
          .dosage {
            text-align: center;
            font-size: 12px;
            padding: 4px 0;
          }
          .instructions {
            flex: 1;
            padding: 4px;
            font-size: 10px;
            border: 1px solid #ddd;
            margin: 4px 0;
            background: #fff;
          }
          .footer {
            display: flex;
            justify-content: space-between;
            font-size: 9px;
            border-top: 1px solid #000;
            padding-top: 4px;
            margin-top: auto;
          }
          .warning {
            text-align: center;
            font-size: 8px;
            font-style: italic;
            color: #666;
          }
          @media print {
            body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="label-container">
          <div class="header">
            <div class="pharmacy-name">PHARMACY</div>
          </div>
          
          <div class="patient-row">
            <span><strong>Patient:</strong> ${patientName}</span>
            <span><strong>MRN:</strong> ${mrn}</span>
          </div>
          
          <div class="medication-name">${medicationName}</div>
          
          <div class="dosage">${medicationDetails}</div>
          
          <div class="instructions">
            <strong>Directions:</strong> ${instructions || 'As directed by physician'}
          </div>
          
          <div class="patient-row">
            <span><strong>Qty:</strong> ${quantityToDispense} ${unit}</span>
            ${batchNumber ? `<span><strong>Lot:</strong> ${batchNumber}</span>` : ''}
            ${expiryDate ? `<span><strong>Exp:</strong> ${expiryDate}</span>` : ''}
          </div>
          
          <div class="footer">
            <span>Date: ${today}</span>
            ${prescriber ? `<span>Prescriber: ${prescriber}</span>` : ''}
          </div>
          
          <div class="warning">Keep out of reach of children. For external/internal use only as directed.</div>
        </div>
      </body>
      </html>
    `;

    const printWindow = window.open('', '_blank', 'width=500,height=300');
    if (printWindow) {
      printWindow.document.write(labelHtml);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(() => {
        printWindow.print();
      }, 250);
    }
  }, [prescription, patientInstructions, quantityToDispense, unit, batchNumber, expiryDate]);

  return (
    <Card shadow="sm" padding="lg" radius="md" withBorder>
      <Stack gap="md">
        {/* Header */}
        <Group justify="space-between">
          <Group gap="xs">
            <IconPill size={24} />
            <Title order={4}>Dispense Medication</Title>
          </Group>
          <Badge
            color={prescription.prescription.priority === 'stat' ? 'red' : 'blue'}
            size="lg"
          >
            {prescription.prescription.priority?.toUpperCase() || 'ROUTINE'}
          </Badge>
        </Group>

        {/* Patient Info */}
        <Card withBorder padding="sm" bg="gray.0">
          <Group justify="space-between">
            <div>
              <Text size="sm" fw={500}>
                {prescription.patient?.name?.[0]
                  ? formatHumanName(prescription.patient.name[0])
                  : 'Unknown Patient'}
              </Text>
              <Text size="xs" c="dimmed">
                MRN: {prescription.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
                  prescription.patient?.id?.slice(0, 8)}
              </Text>
            </div>
            <div>
              <Text size="xs" c="dimmed">
                Prescriber
              </Text>
              <Text size="sm">
                {prescription.prescriber?.name?.[0]
                  ? formatHumanName(prescription.prescriber.name[0])
                  : '-'}
              </Text>
            </div>
          </Group>
        </Card>

        {/* Prescription Details */}
        <Divider label="Prescription Details" labelPosition="left" />

        <Card withBorder padding="sm">
          <Stack gap="xs">
            <Group justify="space-between">
              <Text size="sm" fw={500}>
                {getMedicationName(prescription.prescription)}
              </Text>
            </Group>
            <Text size="sm" c="dimmed">
              {getMedicationDetails(prescription.prescription)}
            </Text>
            {prescription.prescription.dosageInstruction?.[0]?.patientInstruction && (
              <Text size="xs" c="blue">
                Instructions: {prescription.prescription.dosageInstruction[0].patientInstruction}
              </Text>
            )}
          </Stack>
        </Card>

        {/* Dispensing Details */}
        <Divider label="Dispensing Details" labelPosition="left" />

        <Group grow>
          <NumberInput
            label="Quantity to Dispense"
            value={quantityToDispense}
            onChange={(val) => setQuantityToDispense(typeof val === 'number' ? val : 0)}
            min={0}
            required
          />
          <TextInput
            label="Unit"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder="e.g., Tablet, Capsule, ml"
          />
        </Group>

        <Group grow>
          <TextInput
            label="Batch/Lot Number"
            placeholder="Enter batch number"
            value={batchNumber}
            onChange={(e) => setBatchNumber(e.target.value)}
          />
          <TextInput
            label="Expiry Date"
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </Group>

        <Textarea
          label="Patient Instructions"
          placeholder="Instructions for the patient..."
          value={patientInstructions}
          onChange={(e) => setPatientInstructions(e.target.value)}
          rows={2}
        />

        {/* Counseling */}
        <Checkbox
          label="Patient counseling provided"
          description="Confirm that medication counseling was provided to the patient"
          checked={counselingProvided}
          onChange={(e) => setCounselingProvided(e.currentTarget.checked)}
        />

        {/* Notes */}
        <Textarea
          label="Dispensing Notes"
          placeholder="Any additional notes..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
        />

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button
            variant="light"
            leftSection={<IconPrinter size={16} />}
            onClick={handlePrintLabel}
          >
            Print Label
          </Button>
          <Button
            color="green"
            leftSection={<IconCheck size={16} />}
            onClick={handleDispense}
            loading={saving}
          >
            Complete Dispensing
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

function getMedicationName(prescription: MedicationRequest): string {
  if (prescription.medicationCodeableConcept) {
    return prescription.medicationCodeableConcept.text ||
      prescription.medicationCodeableConcept.coding?.[0]?.display ||
      'Unknown Medication';
  }
  if (prescription.medicationReference) {
    return prescription.medicationReference.display || 'Unknown Medication';
  }
  return 'Unknown Medication';
}

function getMedicationDetails(prescription: MedicationRequest): string {
  const dosage = prescription.dosageInstruction?.[0];
  if (!dosage) return '';

  const parts: string[] = [];

  if (dosage.doseAndRate?.[0]?.doseQuantity) {
    const dose = dosage.doseAndRate[0].doseQuantity;
    parts.push(`${dose.value} ${dose.unit || ''}`);
  }

  if (dosage.timing?.code?.text) {
    parts.push(dosage.timing.code.text);
  }

  if (dosage.route?.text || dosage.route?.coding?.[0]?.display) {
    parts.push(dosage.route?.text || dosage.route?.coding?.[0]?.display || '');
  }

  return parts.join(' • ');
}
