// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NativeSelect,
  Skeleton,
  Stack,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName, getDisplayString } from '@medplum/core';
import type { DiagnosticReport, Patient, Practitioner, ServiceRequest, Specimen } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconClock,
  IconDroplet,
  IconPrinter,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

export interface OrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  specimen?: Specimen;
  report?: DiagnosticReport;
}

export interface SampleCollectionProps {
  /** List of orders pending sample collection */
  readonly orders: OrderWithDetails[];
  /** Whether data is loading */
  readonly loading?: boolean;
  /** Callback when collection is completed */
  readonly onUpdate?: () => void;
}

const SAMPLE_TYPES = [
  { value: 'blood', label: 'Blood' },
  { value: 'serum', label: 'Serum' },
  { value: 'plasma', label: 'Plasma' },
  { value: 'urine', label: 'Urine' },
  { value: 'stool', label: 'Stool' },
  { value: 'sputum', label: 'Sputum' },
  { value: 'swab', label: 'Swab' },
  { value: 'csf', label: 'Cerebrospinal Fluid' },
  { value: 'other', label: 'Other' },
];

const CONTAINER_TYPES = [
  { value: 'edta', label: 'EDTA (Purple)' },
  { value: 'plain', label: 'Plain (Red)' },
  { value: 'citrate', label: 'Citrate (Blue)' },
  { value: 'heparin', label: 'Heparin (Green)' },
  { value: 'fluoride', label: 'Fluoride (Gray)' },
  { value: 'urine-cup', label: 'Urine Cup' },
  { value: 'stool-container', label: 'Stool Container' },
  { value: 'swab-tube', label: 'Swab Tube' },
];

const REJECTION_REASONS = [
  { value: 'hemolyzed', label: 'Hemolyzed sample' },
  { value: 'clotted', label: 'Clotted sample' },
  { value: 'insufficient', label: 'Insufficient volume' },
  { value: 'wrong-container', label: 'Wrong container' },
  { value: 'unlabeled', label: 'Unlabeled sample' },
  { value: 'contaminated', label: 'Contaminated sample' },
  { value: 'expired', label: 'Sample expired' },
  { value: 'other', label: 'Other' },
];

interface CollectionFormData {
  sampleType: string;
  containerType: string;
  collectionNotes: string;
  accessionNumber: string;
}

export function SampleCollection(props: SampleCollectionProps): JSX.Element {
  const { orders, loading, onUpdate } = props;
  const medplum = useMedplum();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);
  const [collectModalOpened, { open: openCollectModal, close: closeCollectModal }] = useDisclosure(false);
  const [rejectModalOpened, { open: openRejectModal, close: closeRejectModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);

  const [formData, setFormData] = useState<CollectionFormData>({
    sampleType: 'blood',
    containerType: 'edta',
    collectionNotes: '',
    accessionNumber: '',
  });

  const [rejectionReason, setRejectionReason] = useState('insufficient');
  const [rejectionNotes, setRejectionNotes] = useState('');

  // Generate accession number
  const generateAccessionNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `LAB-${dateStr}-${random}`;
  }, []);

  // Filter orders
  const filteredOrders = useMemo(() => {
    if (!searchTerm) return orders;
    const term = searchTerm.toLowerCase();
    return orders.filter((o) => {
      const patientName = o.patient?.name?.[0]
        ? formatHumanName(o.patient.name[0]).toLowerCase()
        : '';
      const testName = getDisplayString(o.order).toLowerCase();
      return patientName.includes(term) || testName.includes(term);
    });
  }, [orders, searchTerm]);

  const handleOpenCollect = useCallback(
    (order: OrderWithDetails) => {
      setSelectedOrder(order);
      setFormData({
        sampleType: 'blood',
        containerType: 'edta',
        collectionNotes: '',
        accessionNumber: generateAccessionNumber(),
      });
      openCollectModal();
    },
    [generateAccessionNumber, openCollectModal]
  );

  const handleOpenReject = useCallback((order: OrderWithDetails) => {
    setSelectedOrder(order);
    setRejectionReason('insufficient');
    setRejectionNotes('');
    openRejectModal();
  }, [openRejectModal]);

  const handleCollectSample = useCallback(async () => {
    if (!selectedOrder) return;

    setProcessing(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();

      // Create Specimen resource
      const specimen: Specimen = {
        resourceType: 'Specimen',
        identifier: [
          {
            system: 'https://syntelyx-emr.com/accession-number',
            value: formData.accessionNumber,
          },
        ],
        status: 'available',
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/v2-0487',
              code: formData.sampleType,
              display: SAMPLE_TYPES.find((t) => t.value === formData.sampleType)?.label,
            },
          ],
        },
        subject: selectedOrder.patient ? createReference(selectedOrder.patient) : undefined,
        collection: {
          collectedDateTime: now,
          collector: profile ? createReference(profile as Practitioner) : undefined,
        },
        container: [
          {
            type: {
              coding: [
                {
                  system: 'https://syntelyx-emr.com/container-type',
                  code: formData.containerType,
                  display: CONTAINER_TYPES.find((c) => c.value === formData.containerType)?.label,
                },
              ],
            },
          },
        ],
        note: formData.collectionNotes
          ? [{ text: formData.collectionNotes }]
          : undefined,
        request: [createReference(selectedOrder.order)],
      };

      const createdSpecimen = await medplum.createResource(specimen);

      // Update ServiceRequest with specimen reference
      await medplum.updateResource({
        ...selectedOrder.order,
        specimen: [createReference(createdSpecimen)],
      });

      notifications.show({
        title: 'Sample Collected',
        message: `Accession #: ${formData.accessionNumber}`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeCollectModal();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedOrder, formData, medplum, closeCollectModal, onUpdate]);

  const handleRejectSample = useCallback(async () => {
    if (!selectedOrder) return;

    setProcessing(true);
    try {
      // Create rejected specimen record
      const specimen: Specimen = {
        resourceType: 'Specimen',
        status: 'unsatisfactory',
        type: {
          text: 'Rejected sample',
        },
        subject: selectedOrder.patient ? createReference(selectedOrder.patient) : undefined,
        condition: [
          {
            coding: [
              {
                system: 'https://syntelyx-emr.com/specimen-rejection-reason',
                code: rejectionReason,
                display: REJECTION_REASONS.find((r) => r.value === rejectionReason)?.label,
              },
            ],
          },
        ],
        note: rejectionNotes ? [{ text: rejectionNotes }] : undefined,
        request: [createReference(selectedOrder.order)],
      };

      await medplum.createResource(specimen);

      // Update the order status
      await medplum.updateResource({
        ...selectedOrder.order,
        status: 'on-hold',
        note: [
          ...(selectedOrder.order.note || []),
          {
            text: `Sample rejected: ${REJECTION_REASONS.find((r) => r.value === rejectionReason)?.label}${rejectionNotes ? ` - ${rejectionNotes}` : ''}`,
            time: new Date().toISOString(),
          },
        ],
      });

      notifications.show({
        title: 'Sample Rejected',
        message: 'Order has been placed on hold for recollection',
        color: 'yellow',
      });

      closeRejectModal();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedOrder, rejectionReason, rejectionNotes, medplum, closeRejectModal, onUpdate]);

  const getWaitTime = useCallback((order: ServiceRequest): string => {
    if (!order.authoredOn) return '-';
    const orderedTime = new Date(order.authoredOn).getTime();
    const now = Date.now();
    const diffMinutes = Math.floor((now - orderedTime) / (1000 * 60));

    if (diffMinutes < 60) return `${diffMinutes}m`;
    const hours = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    return `${hours}h ${mins}m`;
  }, []);

  const handlePrintLabel = useCallback(() => {
    // In a real implementation, this would trigger label printing
    notifications.show({
      title: 'Print Label',
      message: `Label for ${formData.accessionNumber} sent to printer`,
      color: 'blue',
      icon: <IconPrinter size={16} />,
    });
  }, [formData.accessionNumber]);

  const columns: DataTableColumn<OrderWithDetails>[] = [
    {
      key: 'patient',
      label: 'Patient',
      render: (item) => (
        <div>
          <Text size="sm" fw={500}>
            {item.patient?.name?.[0]
              ? formatHumanName(item.patient.name[0])
              : 'Unknown Patient'}
          </Text>
          <Text size="xs" c="dimmed">
            {item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
              item.patient?.id?.slice(0, 8)}
          </Text>
        </div>
      ),
    },
    {
      key: 'test',
      label: 'Test',
      render: (item) => (
        <>
          <Text size="sm">{getDisplayString(item.order)}</Text>
          {item.order.note?.[0]?.text && (
            <Text size="xs" c="dimmed" lineClamp={1}>
              {item.order.note[0].text}
            </Text>
          )}
        </>
      ),
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (item) => (
        <Badge
          size="sm"
          color={item.order.priority === 'stat' ? 'red' : item.order.priority === 'urgent' ? 'orange' : 'blue'}
          variant="filled"
        >
          {(item.order.priority || 'routine').toUpperCase()}
        </Badge>
      ),
    },
    {
      key: 'waitTime',
      label: 'Wait Time',
      render: (item) => (
        <Group gap="xs">
          <IconClock size={14} />
          <Text size="sm">{getWaitTime(item.order)}</Text>
        </Group>
      ),
    },
  ];

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={60} />
        ))}
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        {/* Search */}
        <TextInput
          placeholder="Search by patient or test..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />

        <DataTable
          data={filteredOrders}
          columns={columns}
          keyExtractor={(item) => item.order.id!}
          onRefresh={onUpdate}
          emptyMessage="No samples pending collection"
          renderRowActions={(item) => (
            <Group gap="xs">
              <Button
                size="xs"
                variant="filled"
                color="green"
                leftSection={<IconDroplet size={14} />}
                onClick={() => handleOpenCollect(item)}
              >
                Collect
              </Button>
              <Tooltip label="Reject Sample">
                <ActionIcon
                  color="red"
                  variant="light"
                  onClick={() => handleOpenReject(item)}
                >
                  <IconX size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          )}
          actionsColumnWidth={180}
        />
      </Stack>

      {/* Collection Modal */}
      <Modal
        opened={collectModalOpened}
        onClose={closeCollectModal}
        title="Collect Sample"
        size="md"
      >
        {selectedOrder && (
          <Stack gap="md">
            {/* Patient/Test Info */}
            <Card withBorder padding="sm">
              <Group justify="space-between">
                <div>
                  <Text size="sm" fw={500}>
                    {selectedOrder.patient?.name?.[0]
                      ? formatHumanName(selectedOrder.patient.name[0])
                      : 'Unknown Patient'}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {getDisplayString(selectedOrder.order)}
                  </Text>
                </div>
                <Badge color={selectedOrder.order.priority === 'stat' ? 'red' : 'blue'}>
                  {selectedOrder.order.priority?.toUpperCase() || 'ROUTINE'}
                </Badge>
              </Group>
            </Card>

            {/* Accession Number */}
            <Group>
              <TextInput
                label="Accession Number"
                value={formData.accessionNumber}
                onChange={(e) => setFormData({ ...formData, accessionNumber: e.target.value })}
                style={{ flex: 1 }}
                required
              />
              <Button
                variant="light"
                mt={24}
                leftSection={<IconPrinter size={16} />}
                onClick={handlePrintLabel}
              >
                Print Label
              </Button>
            </Group>

            {/* Sample Type */}
            <NativeSelect
              label="Sample Type"
              value={formData.sampleType}
              onChange={(e) => setFormData({ ...formData, sampleType: e.target.value })}
              data={SAMPLE_TYPES}
              required
            />

            {/* Container Type */}
            <NativeSelect
              label="Container Type"
              value={formData.containerType}
              onChange={(e) => setFormData({ ...formData, containerType: e.target.value })}
              data={CONTAINER_TYPES}
              required
            />

            {/* Notes */}
            <Textarea
              label="Collection Notes"
              placeholder="Any notes about the collection..."
              value={formData.collectionNotes}
              onChange={(e) => setFormData({ ...formData, collectionNotes: e.target.value })}
              rows={2}
            />

            {/* Actions */}
            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeCollectModal}>
                Cancel
              </Button>
              <Button
                color="green"
                leftSection={<IconCheck size={16} />}
                onClick={handleCollectSample}
                loading={processing}
              >
                Confirm Collection
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>

      {/* Rejection Modal */}
      <Modal
        opened={rejectModalOpened}
        onClose={closeRejectModal}
        title="Reject Sample"
        size="md"
      >
        {selectedOrder && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="red.0">
              <Text size="sm" c="red.8">
                Rejecting sample for:{' '}
                <strong>
                  {selectedOrder.patient?.name?.[0]
                    ? formatHumanName(selectedOrder.patient.name[0])
                    : 'Unknown Patient'}
                </strong>
              </Text>
              <Text size="xs" c="red.6">
                {getDisplayString(selectedOrder.order)}
              </Text>
            </Card>

            <NativeSelect
              label="Rejection Reason"
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              data={REJECTION_REASONS}
              required
            />

            <Textarea
              label="Additional Notes"
              placeholder="Additional details about the rejection..."
              value={rejectionNotes}
              onChange={(e) => setRejectionNotes(e.target.value)}
              rows={3}
            />

            <Group justify="flex-end" mt="md">
              <Button variant="subtle" onClick={closeRejectModal}>
                Cancel
              </Button>
              <Button
                color="red"
                leftSection={<IconX size={16} />}
                onClick={handleRejectSample}
                loading={processing}
              >
                Reject Sample
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
