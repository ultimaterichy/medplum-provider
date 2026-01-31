// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  NativeSelect,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, getReferenceString } from '@medplum/core';
import type { ActivityDefinition, Encounter, Patient, Practitioner, ServiceRequest } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconFlask, IconSearch, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/syntelyx-emr';
import { createChargeItemFromServiceRequest } from '../../utils/chargeitems';
import { showErrorNotification } from '../../utils/notifications';

export interface LabOrderFormProps {
  /** The patient to order labs for */
  readonly patient: Patient;
  /** The encounter context (optional) */
  readonly encounter?: Encounter;
  /** Callback when lab orders are saved */
  readonly onSuccess?: (orders: ServiceRequest[]) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

type LabPriority = 'routine' | 'urgent' | 'stat';

interface LabOrderItem {
  id: string;
  test: ActivityDefinition | null;
  priority: LabPriority;
  clinicalNotes: string;
  fasting: boolean;
}

interface LabTestInfo {
  definition: ActivityDefinition;
  title: string;
  code: string;
  price: number;
  sampleType?: string;
  turnaroundTime?: string;
}

const PRIORITY_OPTIONS = [
  { value: 'routine', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'stat', label: 'STAT (Immediate)' },
];

const SERVICE_CATEGORY_SYSTEM = 'https://syntelyx-emr.com/service-category';

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function createEmptyItem(): LabOrderItem {
  return {
    id: generateId(),
    test: null,
    priority: 'routine',
    clinicalNotes: '',
    fasting: false,
  };
}

function getServicePrice(definition: ActivityDefinition): number | undefined {
  const priceExt = definition.extension?.find((e) => e.url === FHIR_EXTENSIONS.SERVICE_PRICE);
  return priceExt?.valueMoney?.value;
}

function getSampleType(definition: ActivityDefinition): string | undefined {
  const ext = definition.extension?.find((e) => e.url === FHIR_EXTENSIONS.SAMPLE_TYPE);
  return ext?.valueString;
}

function getTurnaroundTime(definition: ActivityDefinition): string | undefined {
  const ext = definition.extension?.find((e) => e.url === FHIR_EXTENSIONS.TURNAROUND_TIME);
  return ext?.valueString;
}

function isLabTest(definition: ActivityDefinition): boolean {
  return definition.topic?.some(
    (t) => t.coding?.some((c) => c.system === SERVICE_CATEGORY_SYSTEM && c.code === 'laboratory')
  ) ?? false;
}

export function LabOrderForm(props: LabOrderFormProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel, compact } = props;

  const medplum = useMedplum();
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<LabOrderItem[]>([createEmptyItem()]);
  const [labTests, setLabTests] = useState<LabTestInfo[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [globalPriority, setGlobalPriority] = useState<LabPriority>('routine');
  const [globalNotes, setGlobalNotes] = useState('');
  const [existingOrders, setExistingOrders] = useState<ServiceRequest[]>([]);

  useEffect(() => {
    medplum
      .searchResources('ActivityDefinition', { status: 'active', _count: '200' })
      .then((definitions) => {
        const labs = definitions
          .filter(isLabTest)
          .map((def) => ({
            definition: def,
            title: def.title || def.name || 'Unknown Test',
            code: def.identifier?.[0]?.value || '',
            price: getServicePrice(def) || 0,
            sampleType: getSampleType(def),
            turnaroundTime: getTurnaroundTime(def),
          }));
        setLabTests(labs);
      })
      .catch((err) => showErrorNotification(err));
  }, [medplum]);

  useEffect(() => {
    if (!encounter?.id) return;
    medplum
      .searchResources('ServiceRequest', {
        encounter: `Encounter/${encounter.id}`,
        category: `${SERVICE_CATEGORY_SYSTEM}|laboratory`,
        _sort: '-_lastUpdated',
        _count: '50',
      })
      .then(setExistingOrders)
      .catch(showErrorNotification);
  }, [medplum, encounter?.id]);

  const handleCancelOrder = useCallback(
    async (order: ServiceRequest) => {
      try {
        const updated = await medplum.updateResource<ServiceRequest>({
          ...order,
          status: 'revoked',
        });
        setExistingOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));

        const orderRef = getReferenceString(order);
        const linkedCharges = await medplum.searchResources('ChargeItem', { _count: '100' });
        const chargeToCancel = linkedCharges.find(
          (c) => c.supportingInformation?.some((s) => s.reference === orderRef) && c.status === 'billable'
        );

        if (chargeToCancel) {
          await medplum.updateResource({ ...chargeToCancel, status: 'not-billable' });
        }

        notifications.show({
          title: 'Lab Order Cancelled',
          message: 'The lab order and its charge have been cancelled',
          color: 'orange',
        });
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  // Filter lab tests based on search
  const filteredTests = useMemo(() => {
    if (!searchTerm) return labTests;
    const term = searchTerm.toLowerCase();
    return labTests.filter(
      (test) =>
        test.title.toLowerCase().includes(term) ||
        test.code.toLowerCase().includes(term) ||
        test.definition.description?.toLowerCase().includes(term)
    );
  }, [labTests, searchTerm]);

  // Get selected test IDs
  const selectedTestIds = useMemo(() => {
    return new Set(items.filter((item) => item.test).map((item) => item.test?.id));
  }, [items]);

  const handleAddTest = useCallback((testInfo: LabTestInfo) => {
    // Check if test is already selected
    setItems((prev) => {
      const alreadySelected = prev.some((item) => item.test?.id === testInfo.definition.id);
      if (alreadySelected) {
        return prev;
      }

      // Find first empty slot or add new
      const emptyIndex = prev.findIndex((item) => !item.test);
      if (emptyIndex >= 0) {
        return prev.map((item, idx) =>
          idx === emptyIndex
            ? { ...item, test: testInfo.definition, priority: globalPriority }
            : item
        );
      }

      return [
        ...prev,
        {
          id: generateId(),
          test: testInfo.definition,
          priority: globalPriority,
          clinicalNotes: '',
          fasting: false,
        },
      ];
    });
  }, [globalPriority]);

  const handleRemoveItem = useCallback((itemId: string) => {
    setItems((prev) => {
      const filtered = prev.filter((item) => item.id !== itemId);
      // Always keep at least one empty item
      if (filtered.length === 0 || filtered.every((item) => item.test)) {
        return [...filtered, createEmptyItem()];
      }
      return filtered;
    });
  }, []);

  const handleItemChange = useCallback(
    <K extends keyof LabOrderItem>(itemId: string, field: K, value: LabOrderItem[K]) => {
      setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)));
    },
    []
  );

  // Calculate total cost
  const totalCost = useMemo(() => {
    return items.reduce((sum, item) => {
      if (item.test) {
        return sum + (getServicePrice(item.test) || 0);
      }
      return sum;
    }, 0);
  }, [items]);

  const handleSave = useCallback(async () => {
    const validItems = items.filter((item) => item.test);

    if (validItems.length === 0) {
      notifications.show({
        title: 'No Tests Selected',
        message: 'Please select at least one lab test',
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

      const orders: ServiceRequest[] = [];

      for (const item of validItems) {
        if (!item.test) continue;

        const serviceRequest: ServiceRequest = {
          resourceType: 'ServiceRequest',
          status: 'active',
          intent: 'order',
          category: [
            {
              coding: [
                {
                  system: SERVICE_CATEGORY_SYSTEM,
                  code: 'laboratory',
                  display: 'Laboratory',
                },
              ],
            },
          ],
          priority: item.priority === 'stat' ? 'stat' : item.priority === 'urgent' ? 'urgent' : 'routine',
          code: item.test.code,
          subject: patientRef,
          encounter: encounterRef,
          authoredOn: now,
          requester: requesterRef,
          instantiatesCanonical: [`ActivityDefinition/${item.test.id}`],
          note: (item.clinicalNotes || globalNotes)
            ? [
                {
                  text: [item.clinicalNotes, globalNotes].filter(Boolean).join('\n'),
                },
              ]
            : undefined,
          patientInstruction: item.fasting ? 'Patient should fast for 8-12 hours before sample collection.' : undefined,
        };

        const created = await medplum.createResource(serviceRequest);
        orders.push(created);

        // Auto-create ChargeItem for billing
        const unitPrice = getServicePrice(item.test) || 0;
        if (unitPrice > 0) {
          await createChargeItemFromServiceRequest(medplum, patient, encounter, created, unitPrice);
        }
      }

      setExistingOrders((prev) => [...orders, ...prev]);
      setItems([createEmptyItem()]);

      notifications.show({
        title: 'Lab Orders Placed',
        message: `${orders.length} lab test(s) ordered successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(orders);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [items, globalNotes, patient, encounter, medplum, onSuccess]);

  const selectedItems = items.filter((item) => item.test);

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Group gap="xs">
            <IconFlask size={24} />
            <Title order={4}>Laboratory Orders</Title>
          </Group>
          {totalCost > 0 && (
            <Badge size="lg" variant="light" color="blue">
              Est. Total: ₦{totalCost.toLocaleString()}
            </Badge>
          )}
        </Group>

        {existingOrders.length > 0 && (
          <Card withBorder padding="sm" bg="gray.0">
            <Stack gap="xs">
              <Text fw={500} size="sm">
                Existing Lab Orders ({existingOrders.filter((o) => o.status === 'active').length} active)
              </Text>
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Test</Table.Th>
                    <Table.Th>Priority</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {existingOrders.map((order) => {
                    const testName = order.code?.text || order.code?.coding?.[0]?.display || 'Unknown';
                    return (
                      <Table.Tr key={order.id} opacity={order.status === 'revoked' ? 0.5 : 1}>
                        <Table.Td>{testName}</Table.Td>
                        <Table.Td>
                          <Badge size="sm" variant="light">
                            {order.priority || 'routine'}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          <Badge
                            size="sm"
                            color={order.status === 'active' ? 'green' : order.status === 'revoked' ? 'red' : 'gray'}
                          >
                            {order.status}
                          </Badge>
                        </Table.Td>
                        <Table.Td>
                          {order.status === 'active' && (
                            <Button size="xs" variant="subtle" color="red" onClick={() => handleCancelOrder(order)}>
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

        <Group grow>
          <NativeSelect
            label="Default Priority"
            value={globalPriority}
            onChange={(e) => setGlobalPriority(e.target.value as LabPriority)}
            data={PRIORITY_OPTIONS}
          />
        </Group>
        <Card withBorder padding="sm">
          <Stack gap="sm">
            <TextInput
              placeholder="Search lab tests..."
              leftSection={<IconSearch size={16} />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            <div style={{ maxHeight: 200, overflowY: 'auto' }}>
              <Stack gap="xs">
                {filteredTests.map((test) => {
                  const isSelected = selectedTestIds.has(test.definition.id);
                  return (
                    <Card
                      key={test.definition.id}
                      withBorder
                      padding="xs"
                      style={{
                        cursor: 'pointer',
                        opacity: isSelected ? 0.6 : 1,
                        backgroundColor: isSelected ? 'var(--mantine-color-green-0)' : undefined,
                      }}
                      onClick={() => !isSelected && handleAddTest(test)}
                    >
                      <Group justify="space-between" wrap="nowrap">
                        <div>
                          <Group gap="xs">
                            <Text fw={500} size="sm">
                              {test.title}
                            </Text>
                            {isSelected && (
                              <Badge size="xs" color="green">
                                Selected
                              </Badge>
                            )}
                          </Group>
                          <Group gap="xs">
                            {test.sampleType && (
                              <Text size="xs" c="dimmed">
                                Sample: {test.sampleType}
                              </Text>
                            )}
                            {test.turnaroundTime && (
                              <Text size="xs" c="dimmed">
                                TAT: {test.turnaroundTime}
                              </Text>
                            )}
                          </Group>
                        </div>
                        <Badge variant="light">₦{test.price.toLocaleString()}</Badge>
                      </Group>
                    </Card>
                  );
                })}
                {filteredTests.length === 0 && (
                  <Text c="dimmed" ta="center" py="md">
                    No lab tests found
                  </Text>
                )}
              </Stack>
            </div>
          </Stack>
        </Card>

        {/* Selected Tests */}
        {selectedItems.length > 0 && (
          <Card withBorder padding="sm">
            <Title order={6} mb="xs">
              Selected Tests ({selectedItems.length})
            </Title>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Test</Table.Th>
                  <Table.Th>Sample</Table.Th>
                  <Table.Th>Priority</Table.Th>
                  <Table.Th>Price</Table.Th>
                  <Table.Th w={40}></Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {selectedItems.map((item) => {
                  const testInfo = labTests.find((t) => t.definition.id === item.test?.id);
                  return (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {item.test?.title || item.test?.name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">{testInfo?.sampleType || '-'}</Text>
                      </Table.Td>
                      <Table.Td>
                        <NativeSelect
                          size="xs"
                          value={item.priority}
                          onChange={(e) => handleItemChange(item.id, 'priority', e.target.value as LabPriority)}
                          data={PRIORITY_OPTIONS}
                          style={{ width: 120 }}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">₦{(testInfo?.price || 0).toLocaleString()}</Text>
                      </Table.Td>
                      <Table.Td>
                        <ActionIcon color="red" variant="subtle" onClick={() => handleRemoveItem(item.id)}>
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>

            {/* Fasting requirements */}
            {selectedItems.some((item) => {
              const title = (item.test?.title || '').toLowerCase();
              return title.includes('fasting') || title.includes('lipid') || title.includes('glucose');
            }) && (
              <Checkbox
                mt="sm"
                label="Patient has been instructed to fast for 8-12 hours"
                checked={items.some((i) => i.fasting)}
                onChange={(e) => {
                  const fasting = e.currentTarget.checked;
                  setItems((prev) => prev.map((item) => ({ ...item, fasting })));
                }}
              />
            )}
          </Card>
        )}

        {/* Clinical Notes */}
        {!compact && (
          <Textarea
            label="Clinical Notes / Indications"
            placeholder="Enter clinical indication for lab tests..."
            value={globalNotes}
            onChange={(e) => setGlobalNotes(e.target.value)}
            rows={2}
          />
        )}

        {/* Actions */}
        <Group justify="flex-end" mt="md">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={handleSave} loading={saving} disabled={selectedItems.length === 0}>
            Order {selectedItems.length} Test{selectedItems.length !== 1 ? 's' : ''}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
