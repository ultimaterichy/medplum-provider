// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Checkbox,
  Divider,
  Group,
  NativeSelect,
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

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'pos', label: 'POS/Card' },
  { value: 'transfer', label: 'Bank Transfer' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'pending', label: 'Payment Pending' },
];

export function DispensingForm(props: DispensingFormProps): JSX.Element {
  const { prescription, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [quantityToDispense, setQuantityToDispense] = useState<number>(
    prescription.prescription.dispenseRequest?.quantity?.value || 0
  );
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [patientInstructions, setPatientInstructions] = useState(
    prescription.prescription.dosageInstruction?.[0]?.patientInstruction || ''
  );
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [amountPaid, setAmountPaid] = useState<number | ''>('');
  const [counselingProvided, setCounselingProvided] = useState(false);
  const [notes, setNotes] = useState('');

  // Calculate estimated cost (in real app, would come from inventory)
  const unitPrice = 500; // Placeholder
  const totalCost = quantityToDispense * unitPrice;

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
          unit: prescription.prescription.dispenseRequest?.quantity?.unit || 'unit',
        },
        whenPrepared: now,
        whenHandedOver: now,
        dosageInstruction: prescription.prescription.dosageInstruction,
        note: notes ? [{ text: notes }] : undefined,
        extension: [
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/batch-number',
            valueString: batchNumber,
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/expiry-date',
            valueDate: expiryDate,
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/payment-method',
            valueString: paymentMethod,
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/amount-paid',
            valueMoney: {
              value: typeof amountPaid === 'number' ? amountPaid : 0,
              currency: 'NGN',
            },
          },
          {
            url: 'https://nigeria-emr.com/fhir/StructureDefinition/counseling-provided',
            valueBoolean: counselingProvided,
          },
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
        message: `${quantityToDispense} ${prescription.prescription.dispenseRequest?.quantity?.unit || 'units'} dispensed successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [
    prescription,
    quantityToDispense,
    batchNumber,
    expiryDate,
    patientInstructions,
    paymentMethod,
    amountPaid,
    counselingProvided,
    notes,
    medplum,
    onSuccess,
  ]);

  const handlePrintLabel = useCallback(() => {
    notifications.show({
      title: 'Printing Label',
      message: 'Medication label sent to printer',
      color: 'blue',
      icon: <IconPrinter size={16} />,
    });
  }, []);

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
            value={prescription.prescription.dispenseRequest?.quantity?.unit || 'units'}
            disabled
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

        {/* Payment Details */}
        <Divider label="Payment" labelPosition="left" />

        <Group grow>
          <NativeSelect
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            data={PAYMENT_METHODS}
          />
          <NumberInput
            label="Amount Paid (₦)"
            value={amountPaid}
            onChange={(val) => setAmountPaid(typeof val === 'number' ? val : '')}
            min={0}
            thousandSeparator=","
          />
        </Group>

        <Card withBorder padding="sm" bg="blue.0">
          <Group justify="space-between">
            <Text size="sm">Total Cost:</Text>
            <Text size="lg" fw={700}>
              ₦{totalCost.toLocaleString()}
            </Text>
          </Group>
        </Card>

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
