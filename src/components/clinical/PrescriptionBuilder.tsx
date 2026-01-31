// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Autocomplete,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  NativeSelect,
  NumberInput,
  Stack,
  Table,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, getDisplayString, getReferenceString } from '@medplum/core';
import type { Encounter, Medication, MedicationRequest, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconPill, IconPlus, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/syntelyx-emr';
import { createChargeItemsFromMedicationRequest } from '../../utils/chargeitems';
import { showErrorNotification } from '../../utils/notifications';

export interface PrescriptionBuilderProps {
  /** The patient to prescribe medications for */
  readonly patient: Patient;
  /** The encounter context (optional) */
  readonly encounter?: Encounter;
  /** Callback when prescriptions are saved */
  readonly onSuccess?: (prescriptions: MedicationRequest[]) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

interface PrescriptionItem {
  id: string;
  medication: Medication | null;
  medicationName: string;
  dosage: string;
  frequency: string;
  route: string;
  duration: number;
  durationUnit: 'd' | 'wk' | 'mo';
  quantity: number;
  refills: number;
  instructions: string;
  substitutionAllowed: boolean;
}

const FREQUENCIES = [
  { value: 'QD', label: 'Once daily (QD)' },
  { value: 'BID', label: 'Twice daily (BID)' },
  { value: 'TID', label: 'Three times daily (TID)' },
  { value: 'QID', label: 'Four times daily (QID)' },
  { value: 'Q4H', label: 'Every 4 hours' },
  { value: 'Q6H', label: 'Every 6 hours' },
  { value: 'Q8H', label: 'Every 8 hours' },
  { value: 'Q12H', label: 'Every 12 hours' },
  { value: 'QHS', label: 'At bedtime (QHS)' },
  { value: 'PRN', label: 'As needed (PRN)' },
  { value: 'STAT', label: 'Immediately (STAT)' },
  { value: 'QOD', label: 'Every other day' },
  { value: 'QWK', label: 'Once weekly' },
];

const ROUTES = [
  { value: 'PO', label: 'Oral (PO)' },
  { value: 'IV', label: 'Intravenous (IV)' },
  { value: 'IM', label: 'Intramuscular (IM)' },
  { value: 'SC', label: 'Subcutaneous (SC)' },
  { value: 'SL', label: 'Sublingual (SL)' },
  { value: 'TOP', label: 'Topical' },
  { value: 'INH', label: 'Inhalation' },
  { value: 'PR', label: 'Rectal (PR)' },
  { value: 'OPH', label: 'Ophthalmic' },
  { value: 'OT', label: 'Otic (ear)' },
  { value: 'NAS', label: 'Nasal' },
];

const DURATION_UNITS = [
  { value: 'd', label: 'days' },
  { value: 'wk', label: 'weeks' },
  { value: 'mo', label: 'months' },
];

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function createEmptyItem(): PrescriptionItem {
  return {
    id: generateId(),
    medication: null,
    medicationName: '',
    dosage: '',
    frequency: 'BID',
    route: 'PO',
    duration: 7,
    durationUnit: 'd',
    quantity: 14,
    refills: 0,
    instructions: '',
    substitutionAllowed: true,
  };
}

function getMedicationPrice(medication: Medication): number | undefined {
  const priceExt = medication.extension?.find((e) => e.url === FHIR_EXTENSIONS.MEDICATION_UNIT_PRICE);
  return priceExt?.valueMoney?.value;
}

function getMedicationBrandNames(medication: Medication): string | undefined {
  const brandsExt = medication.extension?.find((e) => e.url === FHIR_EXTENSIONS.MEDICATION_BRAND_NAMES);
  return brandsExt?.valueString;
}

export function PrescriptionBuilder(props: PrescriptionBuilderProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel, compact } = props;

  const medplum = useMedplum();
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<PrescriptionItem[]>([createEmptyItem()]);
  const [medications, setMedications] = useState<Medication[]>([]);
  const [existingPrescriptions, setExistingPrescriptions] = useState<MedicationRequest[]>([]);
  const [loadingExisting, setLoadingExisting] = useState(false);

  useEffect(() => {
    medplum
      .searchResources('Medication', { status: 'active', _count: '200' })
      .then(setMedications)
      .catch((err) => showErrorNotification(err));
  }, [medplum]);

  useEffect(() => {
    if (!encounter?.id) return;

    setLoadingExisting(true);
    medplum
      .searchResources('MedicationRequest', {
        encounter: `Encounter/${encounter.id}`,
        _sort: '-_lastUpdated',
        _count: '50',
      })
      .then(setExistingPrescriptions)
      .catch(showErrorNotification)
      .finally(() => setLoadingExisting(false));
  }, [medplum, encounter?.id]);

  const handleCancelPrescription = useCallback(
    async (prescription: MedicationRequest) => {
      try {
        const updated = await medplum.updateResource<MedicationRequest>({
          ...prescription,
          status: 'cancelled',
        });
        setExistingPrescriptions((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

        const rxRef = getReferenceString(prescription);
        const linkedCharges = await medplum.searchResources('ChargeItem', { _count: '100' });
        const chargeToCancel = linkedCharges.find(
          (c) => c.supportingInformation?.some((s) => s.reference === rxRef) && c.status === 'billable'
        );

        if (chargeToCancel) {
          await medplum.updateResource({ ...chargeToCancel, status: 'not-billable' });
        }

        notifications.show({
          title: 'Prescription Cancelled',
          message: 'The prescription and its charge have been cancelled',
          color: 'orange',
        });
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  // Create autocomplete data
  const medicationOptions = useMemo(() => {
    return medications.map((med) => ({
      value: med.code?.text || getDisplayString(med),
      medication: med,
    }));
  }, [medications]);

  const handleMedicationSelect = useCallback(
    (itemId: string, value: string) => {
      const selectedMed = medications.find(
        (med) => med.code?.text === value || getDisplayString(med) === value
      );

      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId
            ? {
                ...item,
                medication: selectedMed || null,
                medicationName: value,
                dosage: selectedMed?.code?.text?.match(/\d+\s*mg/i)?.[0] || item.dosage,
              }
            : item
        )
      );
    },
    [medications]
  );

  const handleItemChange = useCallback(
    <K extends keyof PrescriptionItem>(itemId: string, field: K, value: PrescriptionItem[K]) => {
      setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)));
    },
    []
  );

  const handleAddItem = useCallback(() => {
    setItems((prev) => [...prev, createEmptyItem()]);
  }, []);

  const handleRemoveItem = useCallback((itemId: string) => {
    setItems((prev) => {
      if (prev.length === 1) return prev;
      return prev.filter((item) => item.id !== itemId);
    });
  }, []);

  // Calculate total estimated cost
  const totalCost = useMemo(() => {
    return items.reduce((sum, item) => {
      if (item.medication) {
        const unitPrice = getMedicationPrice(item.medication) || 0;
        return sum + unitPrice * item.quantity;
      }
      return sum;
    }, 0);
  }, [items]);

  const handleSave = useCallback(async () => {
    const validItems = items.filter((item) => item.medication && item.dosage);

    if (validItems.length === 0) {
      notifications.show({
        title: 'No Prescriptions',
        message: 'Please add at least one medication with dosage',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const patientRef = createReference(patient);
      const encounterRef = encounter ? { reference: `Encounter/${encounter.id}` } : undefined;
      const profile = medplum.getProfile();
      const requesterRef = profile ? createReference(profile as Practitioner) : undefined;

      const prescriptions: MedicationRequest[] = [];

      for (const item of validItems) {
        if (!item.medication) continue;

        // Calculate end date based on duration
        const endDate = new Date();
        if (item.durationUnit === 'd') {
          endDate.setDate(endDate.getDate() + item.duration);
        } else if (item.durationUnit === 'wk') {
          endDate.setDate(endDate.getDate() + item.duration * 7);
        } else {
          endDate.setMonth(endDate.getMonth() + item.duration);
        }

        const medicationRequest: MedicationRequest = {
          resourceType: 'MedicationRequest',
          status: 'active',
          intent: 'order',
          medicationReference: createReference(item.medication),
          subject: patientRef,
          encounter: encounterRef,
          authoredOn: now,
          requester: requesterRef,
          dosageInstruction: [
            {
              text: `${item.dosage} ${item.route} ${FREQUENCIES.find((f) => f.value === item.frequency)?.label || item.frequency}`,
              timing: {
                code: {
                  coding: [
                    {
                      system: 'http://terminology.hl7.org/CodeSystem/v3-GTSAbbreviation',
                      code: item.frequency,
                    },
                  ],
                },
              },
              route: {
                coding: [
                  {
                    system: 'http://snomed.info/sct',
                    code: item.route,
                    display: ROUTES.find((r) => r.value === item.route)?.label || item.route,
                  },
                ],
              },
              doseAndRate: [
                {
                  doseQuantity: {
                    value: parseFloat(item.dosage) || 1,
                    unit: item.dosage.replace(/[\d.]/g, '').trim() || 'unit',
                  },
                },
              ],
            },
          ],
          dispenseRequest: {
            validityPeriod: {
              start: now.split('T')[0],
              end: endDate.toISOString().split('T')[0],
            },
            numberOfRepeatsAllowed: item.refills,
            quantity: {
              value: item.quantity,
              unit: item.medication.form?.text || 'unit',
            },
            expectedSupplyDuration: {
              value: item.duration,
              unit: item.durationUnit === 'd' ? 'days' : item.durationUnit === 'wk' ? 'weeks' : 'months',
              system: 'http://unitsofmeasure.org',
              code: item.durationUnit,
            },
          },
          substitution: {
            allowedBoolean: item.substitutionAllowed,
          },
          note: item.instructions
            ? [
                {
                  text: item.instructions,
                },
              ]
            : undefined,
        };

        const created = await medplum.createResource(medicationRequest);
        prescriptions.push(created);

        // Auto-create ChargeItem for billing
        const unitPrice = getMedicationPrice(item.medication) || 0;
        if (unitPrice > 0) {
          await createChargeItemsFromMedicationRequest(medplum, patient, encounter, created, unitPrice);
        }
      }

      setExistingPrescriptions((prev) => [...prescriptions, ...prev]);
      setItems([createEmptyItem()]);

      notifications.show({
        title: 'Prescriptions Saved',
        message: `${prescriptions.length} prescription(s) created successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(prescriptions);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [items, patient, encounter, medplum, onSuccess]);

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Group gap="xs">
            <IconPill size={24} />
            <Title order={4}>Prescriptions</Title>
          </Group>
          {totalCost > 0 && (
            <Badge size="lg" variant="light" color="blue">
              Est. Total: ₦{totalCost.toLocaleString()}
            </Badge>
          )}
        </Group>

        {/* Existing Prescriptions */}
        {existingPrescriptions.length > 0 && (
          <Card withBorder padding="sm" bg="gray.0">
            <Stack gap="xs">
              <Text fw={500} size="sm">
                Existing Prescriptions ({existingPrescriptions.filter((p) => p.status === 'active').length} active)
              </Text>
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Medication</Table.Th>
                    <Table.Th>Dosage</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {existingPrescriptions.map((rx) => {
                    const medName =
                      rx.medicationCodeableConcept?.text ||
                      rx.medicationCodeableConcept?.coding?.[0]?.display ||
                      rx.medicationReference?.display ||
                      'Unknown';
                    const dosageText = rx.dosageInstruction?.[0]?.text || '';
                    return (
                      <Table.Tr key={rx.id} opacity={rx.status === 'cancelled' ? 0.5 : 1}>
                        <Table.Td>{medName}</Table.Td>
                        <Table.Td>{dosageText}</Table.Td>
                        <Table.Td>
                          <Badge
                            size="sm"
                            color={rx.status === 'active' ? 'green' : rx.status === 'cancelled' ? 'red' : 'gray'}
                          >
                            {rx.status}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          {rx.status === 'active' && (
                            <Button
                              size="xs"
                              variant="subtle"
                              color="red"
                              onClick={() => handleCancelPrescription(rx)}
                            >
                              Cancel
                            </Button>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Stack>
          </Card>
        )}

        {loadingExisting && <Text size="sm" c="dimmed">Loading existing prescriptions...</Text>}

        {/* New Prescription Items */}
        <Text fw={500} size="sm" mt="md">
          Add New Prescriptions
        </Text>
        <Stack gap="md">
          {items.map((item, index) => (
            <Card key={item.id} withBorder padding="sm" radius="sm">
              <Stack gap="sm">
                <Group justify="space-between" align="flex-start">
                  <Text fw={500} size="sm">
                    Medication #{index + 1}
                  </Text>
                  {items.length > 1 && (
                    <ActionIcon color="red" variant="subtle" onClick={() => handleRemoveItem(item.id)}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  )}
                </Group>

                <Group grow align="flex-start">
                  <Autocomplete
                    label="Medication"
                    placeholder="Search medications..."
                    value={item.medicationName}
                    onChange={(value) => handleMedicationSelect(item.id, value)}
                    data={medicationOptions.map((o) => o.value)}
                    required
                  />
                  <NumberInput
                    label="Dosage"
                    placeholder="e.g., 500"
                    value={item.dosage ? parseFloat(item.dosage) : undefined}
                    onChange={(val) => handleItemChange(item.id, 'dosage', val ? `${val}mg` : '')}
                    min={0}
                    suffix=" mg"
                  />
                </Group>

                {item.medication && (
                  <Group gap="xs">
                    {getMedicationPrice(item.medication) && (
                      <Badge size="sm" variant="outline">
                        ₦{getMedicationPrice(item.medication)}/unit
                      </Badge>
                    )}
                    {getMedicationBrandNames(item.medication) && (
                      <Text size="xs" c="dimmed">
                        Brands: {getMedicationBrandNames(item.medication)}
                      </Text>
                    )}
                  </Group>
                )}

                <Group grow>
                  <NativeSelect
                    label="Frequency"
                    value={item.frequency}
                    onChange={(e) => handleItemChange(item.id, 'frequency', e.target.value)}
                    data={FREQUENCIES.map((f) => ({ value: f.value, label: f.label }))}
                  />
                  <NativeSelect
                    label="Route"
                    value={item.route}
                    onChange={(e) => handleItemChange(item.id, 'route', e.target.value)}
                    data={ROUTES.map((r) => ({ value: r.value, label: r.label }))}
                  />
                </Group>

                <Group grow>
                  <Group gap="xs" grow>
                    <NumberInput
                      label="Duration"
                      value={item.duration}
                      onChange={(val) => handleItemChange(item.id, 'duration', Number(val) || 7)}
                      min={1}
                      max={365}
                      style={{ flex: 1 }}
                    />
                    <NativeSelect
                      label="Unit"
                      value={item.durationUnit}
                      onChange={(e) => handleItemChange(item.id, 'durationUnit', e.target.value as 'd' | 'wk' | 'mo')}
                      data={DURATION_UNITS}
                      style={{ flex: 1 }}
                    />
                  </Group>
                  <NumberInput
                    label="Quantity"
                    value={item.quantity}
                    onChange={(val) => handleItemChange(item.id, 'quantity', Number(val) || 1)}
                    min={1}
                    max={1000}
                  />
                  <NumberInput
                    label="Refills"
                    value={item.refills}
                    onChange={(val) => handleItemChange(item.id, 'refills', Number(val) || 0)}
                    min={0}
                    max={12}
                  />
                </Group>

                {!compact && (
                  <>
                    <Textarea
                      label="Special Instructions"
                      placeholder="e.g., Take with food, avoid alcohol..."
                      value={item.instructions}
                      onChange={(e) => handleItemChange(item.id, 'instructions', e.target.value)}
                      rows={2}
                    />
                    <Checkbox
                      label="Allow generic substitution"
                      checked={item.substitutionAllowed}
                      onChange={(e) => handleItemChange(item.id, 'substitutionAllowed', e.currentTarget.checked)}
                    />
                  </>
                )}

                {item.medication && item.quantity > 0 && (
                  <Text size="sm" c="dimmed" ta="right">
                    Subtotal: ₦{((getMedicationPrice(item.medication) || 0) * item.quantity).toLocaleString()}
                  </Text>
                )}
              </Stack>
            </Card>
          ))}
        </Stack>

        {/* Add Medication Button */}
        <Button variant="light" leftSection={<IconPlus size={16} />} onClick={handleAddItem}>
          Add Another Medication
        </Button>

        {/* Summary Table */}
        {items.some((item) => item.medication) && (
          <Card withBorder padding="sm">
            <Title order={6} mb="xs">
              Prescription Summary
            </Title>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Medication</Table.Th>
                  <Table.Th>Dosage</Table.Th>
                  <Table.Th>Frequency</Table.Th>
                  <Table.Th>Duration</Table.Th>
                  <Table.Th>Qty</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items
                  .filter((item) => item.medication)
                  .map((item) => (
                    <Table.Tr key={item.id}>
                      <Table.Td>{item.medication?.code?.text || item.medicationName}</Table.Td>
                      <Table.Td>{item.dosage}</Table.Td>
                      <Table.Td>{FREQUENCIES.find((f) => f.value === item.frequency)?.label}</Table.Td>
                      <Table.Td>
                        {item.duration} {DURATION_UNITS.find((u) => u.value === item.durationUnit)?.label}
                      </Table.Td>
                      <Table.Td>{item.quantity}</Table.Td>
                    </Table.Tr>
                  ))}
              </Table.Tbody>
            </Table>
          </Card>
        )}

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={handleSave} loading={saving} disabled={!items.some((item) => item.medication && item.dosage)}>
            Save Prescriptions
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
