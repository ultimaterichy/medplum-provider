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
import { IconCheck, IconRadioactive, IconSearch, IconTrash } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS } from '../../types/syntelyx-emr';
import { createChargeItemFromServiceRequest } from '../../utils/chargeitems';
import { showErrorNotification } from '../../utils/notifications';

export interface ImagingOrderFormProps {
  /** The patient to order imaging for */
  readonly patient: Patient;
  /** The encounter context (optional) */
  readonly encounter?: Encounter;
  /** Callback when imaging orders are saved */
  readonly onSuccess?: (orders: ServiceRequest[]) => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

type ImagingPriority = 'routine' | 'urgent' | 'stat';

interface ImagingOrderItem {
  id: string;
  study: ActivityDefinition | null;
  priority: ImagingPriority;
  clinicalNotes: string;
  bodyPart?: string;
  laterality?: 'left' | 'right' | 'bilateral' | '';
  contrastRequired: boolean;
}

interface ImagingStudyInfo {
  definition: ActivityDefinition;
  title: string;
  code: string;
  price: number;
  modality?: string;
}

const PRIORITY_OPTIONS = [
  { value: 'routine', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'stat', label: 'STAT (Immediate)' },
];

const LATERALITY_OPTIONS = [
  { value: '', label: 'N/A' },
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
  { value: 'bilateral', label: 'Bilateral' },
];

const BODY_PARTS = [
  'Head',
  'Neck',
  'Chest',
  'Abdomen',
  'Pelvis',
  'Spine - Cervical',
  'Spine - Thoracic',
  'Spine - Lumbar',
  'Upper Extremity',
  'Lower Extremity',
  'Hand',
  'Foot',
  'Shoulder',
  'Hip',
  'Knee',
  'Ankle',
  'Wrist',
  'Elbow',
];

const SERVICE_CATEGORY_SYSTEM = 'https://syntelyx-emr.com/service-category';

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

function createEmptyItem(): ImagingOrderItem {
  return {
    id: generateId(),
    study: null,
    priority: 'routine',
    clinicalNotes: '',
    bodyPart: undefined,
    laterality: '',
    contrastRequired: false,
  };
}

function getServicePrice(definition: ActivityDefinition): number | undefined {
  const priceExt = definition.extension?.find((e) => e.url === FHIR_EXTENSIONS.SERVICE_PRICE);
  return priceExt?.valueMoney?.value;
}

function isImagingStudy(definition: ActivityDefinition): boolean {
  return definition.topic?.some(
    (t) => t.coding?.some((c) => c.system === SERVICE_CATEGORY_SYSTEM && c.code === 'radiology')
  ) ?? false;
}

function getModality(definition: ActivityDefinition): string | undefined {
  const title = (definition.title || definition.name || '').toLowerCase();
  if (title.includes('x-ray') || title.includes('xray') || title.includes('radiograph')) {
    return 'X-Ray';
  }
  if (title.includes('ultrasound') || title.includes('uss') || title.includes('us ')) {
    return 'Ultrasound';
  }
  if (title.includes('ct') || title.includes('computed tomography')) {
    return 'CT Scan';
  }
  if (title.includes('mri') || title.includes('magnetic resonance')) {
    return 'MRI';
  }
  if (title.includes('ecg') || title.includes('electrocardiogram') || title.includes('ekg')) {
    return 'ECG';
  }
  if (title.includes('echo') || title.includes('echocardiogram')) {
    return 'Echocardiogram';
  }
  return undefined;
}

export function ImagingOrderForm(props: ImagingOrderFormProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel, compact } = props;

  const medplum = useMedplum();
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState<ImagingOrderItem[]>([createEmptyItem()]);
  const [imagingStudies, setImagingStudies] = useState<ImagingStudyInfo[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [globalPriority, setGlobalPriority] = useState<ImagingPriority>('routine');
  const [globalNotes, setGlobalNotes] = useState('');
  const [existingOrders, setExistingOrders] = useState<ServiceRequest[]>([]);

  useEffect(() => {
    medplum
      .searchResources('ActivityDefinition', { status: 'active', _count: '200' })
      .then((definitions) => {
        const studies = definitions
          .filter(isImagingStudy)
          .map((def) => ({
            definition: def,
            title: def.title || def.name || 'Unknown Study',
            code: def.identifier?.[0]?.value || '',
            price: getServicePrice(def) || 0,
            modality: getModality(def),
          }));
        setImagingStudies(studies);
      })
      .catch((err) => showErrorNotification(err));
  }, [medplum]);

  useEffect(() => {
    if (!encounter?.id) return;
    medplum
      .searchResources('ServiceRequest', {
        encounter: `Encounter/${encounter.id}`,
        category: `${SERVICE_CATEGORY_SYSTEM}|radiology`,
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
          title: 'Imaging Order Cancelled',
          message: 'The imaging order and its charge have been cancelled',
          color: 'orange',
        });
      } catch (error) {
        showErrorNotification(error);
      }
    },
    [medplum]
  );

  // Filter imaging studies based on search
  const filteredStudies = useMemo(() => {
    if (!searchTerm) return imagingStudies;
    const term = searchTerm.toLowerCase();
    return imagingStudies.filter(
      (study) =>
        study.title.toLowerCase().includes(term) ||
        study.code.toLowerCase().includes(term) ||
        study.modality?.toLowerCase().includes(term) ||
        study.definition.description?.toLowerCase().includes(term)
    );
  }, [imagingStudies, searchTerm]);

  // Get selected study IDs
  const selectedStudyIds = useMemo(() => {
    return new Set(items.filter((item) => item.study).map((item) => item.study?.id));
  }, [items]);

  const handleAddStudy = useCallback((studyInfo: ImagingStudyInfo) => {
    setItems((prev) => {
      const alreadySelected = prev.some((item) => item.study?.id === studyInfo.definition.id);
      if (alreadySelected) {
        return prev;
      }

      const emptyIndex = prev.findIndex((item) => !item.study);
      if (emptyIndex >= 0) {
        return prev.map((item, idx) =>
          idx === emptyIndex
            ? { ...item, study: studyInfo.definition, priority: globalPriority }
            : item
        );
      }

      return [
        ...prev,
        {
          id: generateId(),
          study: studyInfo.definition,
          priority: globalPriority,
          clinicalNotes: '',
          bodyPart: undefined,
          laterality: '',
          contrastRequired: false,
        },
      ];
    });
  }, [globalPriority]);

  const handleRemoveItem = useCallback((itemId: string) => {
    setItems((prev) => {
      const filtered = prev.filter((item) => item.id !== itemId);
      if (filtered.length === 0 || filtered.every((item) => item.study)) {
        return [...filtered, createEmptyItem()];
      }
      return filtered;
    });
  }, []);

  const handleItemChange = useCallback(
    <K extends keyof ImagingOrderItem>(itemId: string, field: K, value: ImagingOrderItem[K]) => {
      setItems((prev) => prev.map((item) => (item.id === itemId ? { ...item, [field]: value } : item)));
    },
    []
  );

  // Calculate total cost
  const totalCost = useMemo(() => {
    return items.reduce((sum, item) => {
      if (item.study) {
        return sum + (getServicePrice(item.study) || 0);
      }
      return sum;
    }, 0);
  }, [items]);

  const handleSave = useCallback(async () => {
    const validItems = items.filter((item) => item.study);

    if (validItems.length === 0) {
      notifications.show({
        title: 'No Studies Selected',
        message: 'Please select at least one imaging study',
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
        if (!item.study) continue;

        // Build body site if specified
        const bodySite = item.bodyPart
          ? [
              {
                text: item.laterality
                  ? `${item.laterality.charAt(0).toUpperCase() + item.laterality.slice(1)} ${item.bodyPart}`
                  : item.bodyPart,
              },
            ]
          : undefined;

        // Build notes
        const noteTexts: string[] = [];
        if (item.clinicalNotes) noteTexts.push(item.clinicalNotes);
        if (globalNotes) noteTexts.push(globalNotes);
        if (item.contrastRequired) noteTexts.push('Contrast required');

        const serviceRequest: ServiceRequest = {
          resourceType: 'ServiceRequest',
          status: 'active',
          intent: 'order',
          category: [
            {
              coding: [
                {
                  system: SERVICE_CATEGORY_SYSTEM,
                  code: 'radiology',
                  display: 'Radiology',
                },
              ],
            },
          ],
          priority: item.priority === 'stat' ? 'stat' : item.priority === 'urgent' ? 'urgent' : 'routine',
          code: item.study.code,
          subject: patientRef,
          encounter: encounterRef,
          authoredOn: now,
          requester: requesterRef,
          instantiatesCanonical: [`ActivityDefinition/${item.study.id}`],
          bodySite,
          note: noteTexts.length > 0
            ? [{ text: noteTexts.join('\n') }]
            : undefined,
        };

        const created = await medplum.createResource(serviceRequest);
        orders.push(created);

        // Auto-create ChargeItem for billing
        const unitPrice = getServicePrice(item.study) || 0;
        if (unitPrice > 0) {
          await createChargeItemFromServiceRequest(medplum, patient, encounter, created, unitPrice);
        }
      }

      setExistingOrders((prev) => [...orders, ...prev]);
      setItems([createEmptyItem()]);

      notifications.show({
        title: 'Imaging Orders Placed',
        message: `${orders.length} imaging study(s) ordered successfully`,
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

  const selectedItems = items.filter((item) => item.study);

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Group gap="xs">
            <IconRadioactive size={24} />
            <Title order={4}>Imaging Orders</Title>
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
                Existing Imaging Orders ({existingOrders.filter((o) => o.status === 'active').length} active)
              </Text>
              <Table striped highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Study</Table.Th>
                    <Table.Th>Priority</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Action</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {existingOrders.map((order) => {
                    const studyName = order.code?.text || order.code?.coding?.[0]?.display || 'Unknown';
                    return (
                      <Table.Tr key={order.id} opacity={order.status === 'revoked' ? 0.5 : 1}>
                        <Table.Td>{studyName}</Table.Td>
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
            onChange={(e) => setGlobalPriority(e.target.value as ImagingPriority)}
            data={PRIORITY_OPTIONS}
          />
        </Group>
        <Card withBorder padding="sm">
          <Stack gap="sm">
            <TextInput
              placeholder="Search imaging studies..."
              leftSection={<IconSearch size={16} />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            <div style={{ maxHeight: 200, overflowY: 'auto' }}>
              <Stack gap="xs">
                {filteredStudies.map((study) => {
                  const isSelected = selectedStudyIds.has(study.definition.id);
                  return (
                    <Card
                      key={study.definition.id}
                      withBorder
                      padding="xs"
                      style={{
                        cursor: 'pointer',
                        opacity: isSelected ? 0.6 : 1,
                        backgroundColor: isSelected ? 'var(--mantine-color-green-0)' : undefined,
                      }}
                      onClick={() => !isSelected && handleAddStudy(study)}
                    >
                      <Group justify="space-between" wrap="nowrap">
                        <div>
                          <Group gap="xs">
                            <Text fw={500} size="sm">
                              {study.title}
                            </Text>
                            {isSelected && (
                              <Badge size="xs" color="green">
                                Selected
                              </Badge>
                            )}
                          </Group>
                          {study.modality && (
                            <Badge size="xs" variant="outline" mt={4}>
                              {study.modality}
                            </Badge>
                          )}
                        </div>
                        <Badge variant="light">₦{study.price.toLocaleString()}</Badge>
                      </Group>
                    </Card>
                  );
                })}
                {filteredStudies.length === 0 && (
                  <Text c="dimmed" ta="center" py="md">
                    No imaging studies found
                  </Text>
                )}
              </Stack>
            </div>
          </Stack>
        </Card>

        {/* Selected Studies */}
        {selectedItems.length > 0 && (
          <Card withBorder padding="sm">
            <Title order={6} mb="xs">
              Selected Studies ({selectedItems.length})
            </Title>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Study</Table.Th>
                  <Table.Th>Body Part</Table.Th>
                  <Table.Th>Priority</Table.Th>
                  <Table.Th>Price</Table.Th>
                  <Table.Th w={40}></Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {selectedItems.map((item) => {
                  const studyInfo = imagingStudies.find((s) => s.definition.id === item.study?.id);
                  return (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        <Text size="sm" fw={500}>
                          {item.study?.title || item.study?.name}
                        </Text>
                        {studyInfo?.modality && (
                          <Badge size="xs" variant="outline">
                            {studyInfo.modality}
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs">
                          <NativeSelect
                            size="xs"
                            value={item.bodyPart || ''}
                            onChange={(e) => handleItemChange(item.id, 'bodyPart', e.target.value || undefined)}
                            data={[{ value: '', label: 'Select...' }, ...BODY_PARTS.map((p) => ({ value: p, label: p }))]}
                            style={{ width: 110 }}
                          />
                          <NativeSelect
                            size="xs"
                            value={item.laterality || ''}
                            onChange={(e) => handleItemChange(item.id, 'laterality', e.target.value as '' | 'left' | 'right' | 'bilateral')}
                            data={LATERALITY_OPTIONS}
                            style={{ width: 80 }}
                          />
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <NativeSelect
                          size="xs"
                          value={item.priority}
                          onChange={(e) => handleItemChange(item.id, 'priority', e.target.value as ImagingPriority)}
                          data={PRIORITY_OPTIONS}
                          style={{ width: 100 }}
                        />
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm">₦{(studyInfo?.price || 0).toLocaleString()}</Text>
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

            {/* Contrast checkbox */}
            <Checkbox
              mt="sm"
              label="Contrast required"
              checked={items.some((i) => i.contrastRequired)}
              onChange={(e) => {
                const contrastRequired = e.currentTarget.checked;
                setItems((prev) => prev.map((item) => (item.study ? { ...item, contrastRequired } : item)));
              }}
            />
          </Card>
        )}

        {/* Clinical Notes */}
        {!compact && (
          <Textarea
            label="Clinical Notes / Indications"
            placeholder="Enter clinical indication for imaging..."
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
            Order {selectedItems.length} Study{selectedItems.length !== 1 ? 's' : ''}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
