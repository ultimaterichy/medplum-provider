// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  ThemeIcon,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { formatHumanName, getDisplayString } from '@medplum/core';
import type { DiagnosticReport, Patient, Practitioner, ServiceRequest, Specimen } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconAlertTriangle,
  IconCheck,
  IconClipboardCheck,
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

export interface ResultValidationProps {
  /** List of orders with pending validation */
  readonly orders: OrderWithDetails[];
  /** Whether data is loading */
  readonly loading?: boolean;
  /** Callback when validation is completed */
  readonly onUpdate?: () => void;
}

interface ResultDisplay {
  name: string;
  value: string;
  unit?: string;
  referenceRange?: string;
  interpretation?: string;
  isAbnormal: boolean;
  isCritical: boolean;
}

export function ResultValidation(props: ResultValidationProps): JSX.Element {
  const { orders, loading, onUpdate } = props;
  const medplum = useMedplum();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<OrderWithDetails | null>(null);
  const [results, setResults] = useState<ResultDisplay[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [modalOpened, { open: openModal, close: closeModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);
  const [validationComment, setValidationComment] = useState('');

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

  // Load results for selected order
  const loadResults = useCallback(
    async (order: OrderWithDetails) => {
      if (!order.report) return;

      setLoadingResults(true);
      try {
        // Get observations linked to the report
        const observations = await medplum.searchResources('Observation', {
          'based-on': `ServiceRequest/${order.order.id}`,
          _count: '50',
        });

        const resultDisplays: ResultDisplay[] = observations.map((obs) => {
          const name = obs.code?.text || obs.code?.coding?.[0]?.display || 'Unknown';
          let value = '';
          let unit = '';

          if (obs.valueQuantity) {
            value = obs.valueQuantity.value?.toString() || '';
            unit = obs.valueQuantity.unit || '';
          } else if (obs.valueString) {
            value = obs.valueString;
          } else if (obs.valueCodeableConcept) {
            value = obs.valueCodeableConcept.text || obs.valueCodeableConcept.coding?.[0]?.display || '';
          }

          const referenceRange = obs.referenceRange?.[0];
          let rangeStr = '';
          if (referenceRange) {
            const low = referenceRange.low?.value;
            const high = referenceRange.high?.value;
            if (low !== undefined && high !== undefined) {
              rangeStr = `${low} - ${high}`;
            } else if (low !== undefined) {
              rangeStr = `> ${low}`;
            } else if (high !== undefined) {
              rangeStr = `< ${high}`;
            }
          }

          const interpretation = obs.interpretation?.[0]?.coding?.[0]?.code;
          const isAbnormal = interpretation === 'A' || interpretation === 'H' || interpretation === 'L';
          const isCritical = interpretation === 'HH' || interpretation === 'LL';

          return {
            name,
            value,
            unit,
            referenceRange: rangeStr,
            interpretation: interpretation || 'N',
            isAbnormal,
            isCritical,
          };
        });

        setResults(resultDisplays);
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setLoadingResults(false);
      }
    },
    [medplum]
  );

  const handleOpenValidation = useCallback(
    (order: OrderWithDetails) => {
      setSelectedOrder(order);
      setValidationComment('');
      loadResults(order);
      openModal();
    },
    [loadResults, openModal]
  );

  const handleApprove = useCallback(async () => {
    if (!selectedOrder?.report) return;

    setProcessing(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();

      // Update DiagnosticReport to final
      await medplum.updateResource({
        ...selectedOrder.report,
        status: 'final',
        issued: now,
        conclusion: validationComment || undefined,
        resultsInterpreter: profile
          ? [
              {
                reference: `Practitioner/${profile.id}`,
                display: profile.name?.[0] ? formatHumanName(profile.name[0]) : undefined,
              },
            ]
          : undefined,
      });

      // Update ServiceRequest to completed
      await medplum.updateResource({
        ...selectedOrder.order,
        status: 'completed',
      });

      notifications.show({
        title: 'Results Validated',
        message: 'Results have been approved and released',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeModal();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedOrder, validationComment, medplum, closeModal, onUpdate]);

  const handleReject = useCallback(async () => {
    if (!selectedOrder?.report) return;

    if (!validationComment.trim()) {
      notifications.show({
        title: 'Comment Required',
        message: 'Please provide a reason for rejection',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      // Update DiagnosticReport to cancelled
      await medplum.updateResource({
        ...selectedOrder.report,
        status: 'cancelled',
        conclusion: `Rejected: ${validationComment}`,
      });

      // Update ServiceRequest back to active for reprocessing
      await medplum.updateResource({
        ...selectedOrder.order,
        status: 'active',
        note: [
          ...(selectedOrder.order.note || []),
          {
            text: `Results rejected: ${validationComment}`,
            time: new Date().toISOString(),
          },
        ],
      });

      notifications.show({
        title: 'Results Rejected',
        message: 'Order has been returned for reprocessing',
        color: 'yellow',
      });

      closeModal();
      onUpdate?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedOrder, validationComment, medplum, closeModal, onUpdate]);

  const getInterpretationBadge = (interp: string, isAbnormal: boolean, isCritical: boolean) => {
    if (isCritical) {
      return (
        <Badge color="red" variant="filled">
          CRITICAL
        </Badge>
      );
    }
    if (isAbnormal) {
      return (
        <Badge color="orange" variant="light">
          {interp === 'H' ? 'HIGH' : interp === 'L' ? 'LOW' : 'ABNORMAL'}
        </Badge>
      );
    }
    return (
      <Badge color="green" variant="light">
        NORMAL
      </Badge>
    );
  };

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
      render: (item) => <Text size="sm">{getDisplayString(item.order)}</Text>,
    },
    {
      key: 'priority',
      label: 'Priority',
      render: (item) => (
        <Badge
          size="sm"
          color={item.order.priority === 'stat' ? 'red' : item.order.priority === 'urgent' ? 'orange' : 'blue'}
        >
          {(item.order.priority || 'routine').toUpperCase()}
        </Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: () => (
        <Badge size="sm" color="orange" variant="light">
          Pending Validation
        </Badge>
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
          emptyMessage="No results pending validation"
          renderRowActions={(item) => (
            <Button
              size="xs"
              variant="filled"
              leftSection={<IconClipboardCheck size={14} />}
              onClick={() => handleOpenValidation(item)}
            >
              Review
            </Button>
          )}
          actionsColumnWidth={120}
        />
      </Stack>

      {/* Validation Modal */}
      <Modal
        opened={modalOpened}
        onClose={closeModal}
        title="Validate Results"
        size="lg"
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

            {/* Results Table */}
            <Divider label="Results" labelPosition="left" />

            {loadingResults ? (
              <Stack gap="xs">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} height={40} />
                ))}
              </Stack>
            ) : results.length === 0 ? (
              <Text c="dimmed" ta="center" py="md">
                No results found
              </Text>
            ) : (
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Parameter</Table.Th>
                    <Table.Th>Result</Table.Th>
                    <Table.Th>Reference Range</Table.Th>
                    <Table.Th>Status</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {results.map((result, idx) => (
                    <Table.Tr
                      key={idx}
                      bg={result.isCritical ? 'red.0' : result.isAbnormal ? 'orange.0' : undefined}
                    >
                      <Table.Td>
                        <Text size="sm" fw={result.isAbnormal ? 600 : 400}>
                          {result.name}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        <Group gap="xs">
                          <Text size="sm" fw={500}>
                            {result.value}
                          </Text>
                          {result.unit && (
                            <Text size="xs" c="dimmed">
                              {result.unit}
                            </Text>
                          )}
                        </Group>
                      </Table.Td>
                      <Table.Td>
                        <Text size="sm" c="dimmed">
                          {result.referenceRange || '-'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {getInterpretationBadge(result.interpretation || 'N', result.isAbnormal, result.isCritical)}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            )}

            {/* Critical Values Warning */}
            {results.some((r) => r.isCritical) && (
              <Card withBorder padding="sm" bg="red.0">
                <Group gap="sm">
                  <ThemeIcon color="red" variant="light">
                    <IconAlertTriangle size={20} />
                  </ThemeIcon>
                  <Text size="sm" c="red.8" fw={500}>
                    Critical values detected! Ensure ordering physician is notified.
                  </Text>
                </Group>
              </Card>
            )}

            {/* Validation Comment */}
            <Textarea
              label="Validation Comment"
              placeholder="Add any comments or notes (required for rejection)..."
              value={validationComment}
              onChange={(e) => setValidationComment(e.target.value)}
              rows={3}
            />

            {/* Actions */}
            <Group justify="flex-end" mt="md">
              <Button
                variant="light"
                color="red"
                leftSection={<IconX size={16} />}
                onClick={handleReject}
                loading={processing}
              >
                Reject
              </Button>
              <Button
                color="green"
                leftSection={<IconCheck size={16} />}
                onClick={handleApprove}
                loading={processing}
              >
                Approve & Release
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
