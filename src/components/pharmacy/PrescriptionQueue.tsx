// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Menu,
  NativeSelect,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { formatHumanName } from '@medplum/core';
import type { MedicationDispense, MedicationRequest, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconClock,
  IconDotsVertical,
  IconMessage,
  IconPill,
  IconPlayerPlay,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';

export type PaymentStatus = 'unpaid' | 'invoiced' | 'paid' | 'no-charge';

export interface PrescriptionWithDetails {
  prescription: MedicationRequest;
  patient?: Patient;
  prescriber?: Practitioner;
  dispense?: MedicationDispense;
  paymentStatus: PaymentStatus;
}

export interface PrescriptionQueueProps {
  /** List of prescriptions in the queue */
  readonly prescriptions: PrescriptionWithDetails[];
  /** Whether data is loading */
  readonly loading?: boolean;
  /** Callback when a prescription is selected */
  readonly onSelect?: (prescription: PrescriptionWithDetails) => void;
  /** Callback when prescription is updated */
  readonly onUpdate?: () => void;
}

const PRIORITY_COLORS: Record<string, string> = {
  stat: 'red',
  urgent: 'orange',
  routine: 'blue',
  asap: 'yellow',
};

const PAYMENT_STATUS_CONFIG: Record<PaymentStatus, { label: string; color: string }> = {
  paid: { label: 'Paid', color: 'green' },
  invoiced: { label: 'Invoiced', color: 'yellow' },
  unpaid: { label: 'Unpaid', color: 'red' },
  'no-charge': { label: 'No Charge', color: 'gray' },
};

export function PrescriptionQueue(props: PrescriptionQueueProps): JSX.Element {
  const { prescriptions, loading, onSelect, onUpdate } = props;
  const medplum = useMedplum();

  const [searchTerm, setSearchTerm] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Filter prescriptions
  const filteredPrescriptions = useMemo(() => {
    let filtered = prescriptions;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((p) => {
        const patientName = p.patient?.name?.[0]
          ? formatHumanName(p.patient.name[0]).toLowerCase()
          : '';
        const medName = getMedicationName(p.prescription).toLowerCase();
        return patientName.includes(term) || medName.includes(term);
      });
    }

    if (priorityFilter !== 'all') {
      filtered = filtered.filter((p) => p.prescription.priority === priorityFilter);
    }

    // Sort by priority then by time
    return filtered.sort((a, b) => {
      const priorityOrder: Record<string, number> = { stat: 0, urgent: 1, asap: 2, routine: 3 };
      const aPriority = priorityOrder[a.prescription.priority || 'routine'] || 3;
      const bPriority = priorityOrder[b.prescription.priority || 'routine'] || 3;
      if (aPriority !== bPriority) return aPriority - bPriority;

      const aTime = new Date(a.prescription.authoredOn || 0).getTime();
      const bTime = new Date(b.prescription.authoredOn || 0).getTime();
      return aTime - bTime;
    });
  }, [prescriptions, searchTerm, priorityFilter]);

  const handleHoldPrescription = useCallback(
    async (prescription: PrescriptionWithDetails) => {
      setProcessingId(prescription.prescription.id!);
      try {
        await medplum.updateResource({
          ...prescription.prescription,
          status: 'on-hold',
        });

        notifications.show({
          title: 'Prescription On Hold',
          message: 'Prescription has been placed on hold',
          color: 'yellow',
        });

        onUpdate?.();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, onUpdate]
  );

  const handleResumePrescription = useCallback(
    async (prescription: PrescriptionWithDetails) => {
      setProcessingId(prescription.prescription.id!);
      try {
        await medplum.updateResource({
          ...prescription.prescription,
          status: 'active',
        });

        notifications.show({
          title: 'Prescription Resumed',
          message: 'Prescription is now active again',
          color: 'green',
        });

        onUpdate?.();
      } catch (error) {
        showErrorNotification(error);
      } finally {
        setProcessingId(null);
      }
    },
    [medplum, onUpdate]
  );

  const handleQueryPrescriber = useCallback((prescription: PrescriptionWithDetails) => {
    // In a real implementation, this would open a communication with the prescriber
    notifications.show({
      title: 'Query Sent',
      message: `Query sent to ${prescription.prescriber?.name?.[0] ? formatHumanName(prescription.prescriber.name[0]) : 'prescriber'}`,
      color: 'blue',
      icon: <IconMessage size={16} />,
    });
  }, []);

  const getWaitTime = useCallback((prescription: MedicationRequest): string => {
    if (!prescription.authoredOn) return '-';
    const orderedTime = new Date(prescription.authoredOn).getTime();
    const now = Date.now();
    const diffMinutes = Math.floor((now - orderedTime) / (1000 * 60));

    if (diffMinutes < 60) return `${diffMinutes}m`;
    const hours = Math.floor(diffMinutes / 60);
    const mins = diffMinutes % 60;
    return `${hours}h ${mins}m`;
  }, []);

  const columns: DataTableColumn<PrescriptionWithDetails>[] = useMemo(
    () => [
      {
        key: 'patient',
        label: 'Patient',
        render: (item) => (
          <div>
            <Text size="sm" fw={500}>
              {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown Patient'}
            </Text>
            <Text size="xs" c="dimmed">
              {item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
                item.patient?.id?.slice(0, 8)}
            </Text>
          </div>
        ),
      },
      {
        key: 'medication',
        label: 'Medication',
        render: (item) => (
          <div>
            <Text size="sm" fw={500}>
              {getMedicationName(item.prescription)}
            </Text>
            <Text size="xs" c="dimmed">
              {getMedicationDetails(item.prescription)}
            </Text>
          </div>
        ),
      },
      {
        key: 'prescriber',
        label: 'Prescriber',
        render: (item) => (
          <Text size="sm">
            {item.prescriber?.name?.[0] ? formatHumanName(item.prescriber.name[0]) : '-'}
          </Text>
        ),
      },
      {
        key: 'priority',
        label: 'Priority',
        render: (item) => (
          <Badge
            size="sm"
            color={PRIORITY_COLORS[item.prescription.priority || 'routine']}
            variant="filled"
          >
            {(item.prescription.priority || 'routine').toUpperCase()}
          </Badge>
        ),
      },
      {
        key: 'waitTime',
        label: 'Wait Time',
        render: (item) => (
          <Group gap="xs">
            <IconClock size={14} />
            <Text size="sm">{getWaitTime(item.prescription)}</Text>
          </Group>
        ),
      },
      {
        key: 'payment',
        label: 'Payment',
        render: (item) => {
          const config = PAYMENT_STATUS_CONFIG[item.paymentStatus];
          return (
            <Badge size="sm" color={config.color} variant="light">
              {config.label}
            </Badge>
          );
        },
      },
      {
        key: 'status',
        label: 'Status',
        render: (item) => {
          if (item.prescription.status === 'on-hold') {
            return (
              <Badge size="sm" color="red" variant="filled">
                ON HOLD
              </Badge>
            );
          }
          return (
            <Badge size="sm" color="blue" variant="light">
              Active
            </Badge>
          );
        },
      },
    ],
    [getWaitTime]
  );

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
    <Stack gap="md">
      {/* Filters */}
      <Group>
        <TextInput
          placeholder="Search by patient or medication..."
          leftSection={<IconSearch size={16} />}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          style={{ flex: 1 }}
        />
        <NativeSelect
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          data={[
            { value: 'all', label: 'All Priorities' },
            { value: 'stat', label: 'STAT' },
            { value: 'urgent', label: 'Urgent' },
            { value: 'routine', label: 'Routine' },
          ]}
          style={{ width: 150 }}
        />
      </Group>

      {/* Prescriptions Table */}
      <DataTable
        data={filteredPrescriptions}
        columns={columns}
        keyExtractor={(item) => item.prescription.id!}
        onRefresh={onUpdate}
        emptyMessage="No prescriptions in queue"
        actionsColumnWidth={150}
        renderRowActions={(item) => {
          const isPaid = item.paymentStatus === 'paid' || item.paymentStatus === 'no-charge';
          const isOnHold = item.prescription.status === 'on-hold';
          const canProcess = isPaid && !isOnHold;
          const disabledReason = isOnHold
            ? 'On Hold - resume first'
            : `${PAYMENT_STATUS_CONFIG[item.paymentStatus].label}`;
          return (
            <Group gap="xs">
              {canProcess ? (
                <Tooltip label="Dispense medication">
                  <Button
                    size="xs"
                    variant="filled"
                    color="green"
                    leftSection={<IconPlayerPlay size={14} />}
                    onClick={() => onSelect?.(item)}
                    loading={processingId === item.prescription.id}
                  >
                    Process
                  </Button>
                </Tooltip>
              ) : (
                <Tooltip label={`Cannot process - ${disabledReason}`}>
                  <Button size="xs" variant="light" color="gray" disabled leftSection={<IconPlayerPlay size={14} />}>
                    Process
                  </Button>
                </Tooltip>
              )}
              <Menu position="bottom-end">
                <Menu.Target>
                  <ActionIcon variant="subtle">
                    <IconDotsVertical size={16} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconMessage size={14} />}
                    onClick={() => handleQueryPrescriber(item)}
                  >
                    Query Prescriber
                  </Menu.Item>
                  {item.prescription.status === 'on-hold' ? (
                    <Menu.Item
                      leftSection={<IconPlayerPlay size={14} />}
                      color="green"
                      onClick={() => handleResumePrescription(item)}
                    >
                      Resume
                    </Menu.Item>
                  ) : (
                    <Menu.Item
                      leftSection={<IconX size={14} />}
                      color="yellow"
                      onClick={() => handleHoldPrescription(item)}
                    >
                      Place On Hold
                    </Menu.Item>
                  )}
                </Menu.Dropdown>
              </Menu>
            </Group>
          );
        }}
      />
    </Stack>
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
  } else if (dosage.timing?.repeat?.frequency && dosage.timing?.repeat?.period) {
    parts.push(`${dosage.timing.repeat.frequency}x/${dosage.timing.repeat.period}${dosage.timing.repeat.periodUnit}`);
  }

  if (dosage.route?.text || dosage.route?.coding?.[0]?.display) {
    parts.push(dosage.route?.text || dosage.route?.coding?.[0]?.display || '');
  }

  return parts.join(' | ');
}
