// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { formatDate, formatHumanName, getReferenceString } from '@medplum/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconClock,
  IconHeartbeat,
  IconSearch,
  IconUser,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { FHIR_EXTENSIONS, TRIAGE_LEVELS, type TriageLevel } from '../../types/syntelyx-emr';
import { showErrorNotification } from '../../utils/notifications';
import { VitalsEntry } from '../clinical/VitalsEntry';
import { DataTable } from '../common/DataTable';
import type { DataTableColumn } from '../common/DataTable';
import { PatientSummaryPanel } from '../common/PatientSummaryPanel';

interface PatientVitalsStatus {
  encounter: Encounter;
  patient: Patient | undefined;
  queueNumber: number | undefined;
  triageLevel: TriageLevel;
  checkInTime: string | undefined;
  hasVitals: boolean;
  waitTime: string;
}

export function VitalsStation(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState<PatientVitalsStatus[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<PatientVitalsStatus | null>(null);
  const [vitalsModalOpened, { open: openVitalsModal, close: closeVitalsModal }] = useDisclosure(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const today = new Date().toISOString().split('T')[0];

      const encounters = await medplum.searchResources('Encounter', {
        status: 'arrived',
        class: 'AMB',
        date: `ge${today}`,
        _sort: '-_lastUpdated',
        _count: '100',
      });

      const patientStatuses: PatientVitalsStatus[] = await Promise.all(
        encounters.map(async (encounter) => {
          const patientId = encounter.subject?.reference?.split('/')[1];
          const patient = patientId
            ? await medplum.readResource('Patient', patientId).catch(() => undefined)
            : undefined;

          const queueNumber = encounter.extension?.find(
            (e) => e.url === FHIR_EXTENSIONS.QUEUE_NUMBER
          )?.valueInteger;

          const checkInTime = encounter.extension?.find(
            (e) => e.url === FHIR_EXTENSIONS.CHECK_IN_TIME
          )?.valueDateTime;

          const triageLevelCode = encounter.priority?.coding?.find(
            (c) => c.system === 'https://syntelyx-emr.com/triage-level'
          )?.code as TriageLevel || 'green';

          const vitals = await medplum.searchResources('Observation', {
            encounter: getReferenceString(encounter),
            category: 'vital-signs',
            _count: '1',
          });

          const waitTime = checkInTime ? getWaitTime(checkInTime) : '-';

          return {
            encounter,
            patient,
            queueNumber,
            triageLevel: triageLevelCode,
            checkInTime,
            hasVitals: vitals.length > 0,
            waitTime,
          };
        })
      );

      setPatients(patientStatuses);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const filteredPatients = useMemo(() => {
    if (!searchTerm) return patients;
    const term = searchTerm.toLowerCase();
    return patients.filter((p) => {
      const name = p.patient?.name?.[0] ? formatHumanName(p.patient.name[0]).toLowerCase() : '';
      const mrn = p.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value?.toLowerCase() || '';
      const queue = p.queueNumber?.toString() || '';
      return name.includes(term) || mrn.includes(term) || queue.includes(term);
    });
  }, [patients, searchTerm]);

  const needingVitals = useMemo(() => filteredPatients.filter((p) => !p.hasVitals), [filteredPatients]);
  const vitalsComplete = useMemo(() => filteredPatients.filter((p) => p.hasVitals), [filteredPatients]);

  const handleSelectPatient = useCallback((patient: PatientVitalsStatus) => {
    setSelectedPatient(patient);
    openVitalsModal();
  }, [openVitalsModal]);

  const handleVitalsSuccess = useCallback(() => {
    closeVitalsModal();
    setSelectedPatient(null);
    loadPatients();
  }, [closeVitalsModal, loadPatients]);

  const handleCloseModal = useCallback(() => {
    closeVitalsModal();
    setSelectedPatient(null);
  }, [closeVitalsModal]);

  const columns: DataTableColumn<PatientVitalsStatus>[] = useMemo(
    () => [
      {
        key: 'queue',
        label: '#',
        render: (item) => (
          <Badge size="lg" variant="light" color="gray">
            {item.queueNumber || '-'}
          </Badge>
        ),
      },
      {
        key: 'patient',
        label: 'Patient',
        render: (item) => (
          <div>
            <Text fw={500}>
              {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
            </Text>
            <Text size="xs" c="dimmed">
              MRN: {item.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value || item.patient?.id?.slice(0, 8)}
            </Text>
          </div>
        ),
      },
      {
        key: 'triage',
        label: 'Triage',
        render: (item) => {
          const info = TRIAGE_LEVELS[item.triageLevel];
          return (
            <Badge
              size="sm"
              style={{ backgroundColor: info.color, color: item.triageLevel === 'yellow' ? '#000' : '#fff' }}
            >
              {info.name}
            </Badge>
          );
        },
      },
      {
        key: 'waitTime',
        label: 'Wait Time',
        render: (item) => (
          <Group gap="xs">
            <IconClock size={14} />
            <Text size="sm">{item.waitTime}</Text>
          </Group>
        ),
      },
      {
        key: 'vitals',
        label: 'Vitals',
        render: (item) =>
          item.hasVitals ? (
            <Badge color="green" leftSection={<IconCheck size={12} />}>
              Complete
            </Badge>
          ) : (
            <Badge color="orange" variant="light">
              Pending
            </Badge>
          ),
      },
    ],
    []
  );

  return (
    <>
      <Stack gap="lg">
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Group justify="space-between">
              <Group gap="xs">
                <IconHeartbeat size={24} />
                <Title order={4}>Vitals Station</Title>
              </Group>
              <Group gap="xs">
                <Badge color="orange" size="lg">
                  {needingVitals.length} pending
                </Badge>
                <Badge color="green" size="lg" variant="light">
                  {vitalsComplete.length} complete
                </Badge>
              </Group>
            </Group>

            <TextInput
              placeholder="Search by name, MRN, or queue number..."
              leftSection={<IconSearch size={16} />}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            {loading ? (
              <Stack gap="sm">
                <Skeleton height={50} />
                <Skeleton height={50} />
                <Skeleton height={50} />
              </Stack>
            ) : (
              <DataTable
                data={filteredPatients}
                columns={columns}
                keyExtractor={(item) => item.encounter.id || ''}
                emptyMessage="No patients waiting for vitals"
                renderRowActions={(item) => (
                  <Button
                    size="xs"
                    variant={item.hasVitals ? 'light' : 'filled'}
                    leftSection={<IconHeartbeat size={14} />}
                    onClick={() => handleSelectPatient(item)}
                  >
                    {item.hasVitals ? 'Update' : 'Record'}
                  </Button>
                )}
              />
            )}
          </Stack>
        </Card>
      </Stack>

      <Modal
        opened={vitalsModalOpened}
        onClose={handleCloseModal}
        title="Record Vital Signs"
        size="xl"
      >
        {selectedPatient?.patient && (
          <Stack gap="md">
            <Card withBorder padding="sm" bg="gray.0">
              <Group gap="md">
                <IconUser size={24} />
                <div>
                  <Text fw={600}>
                    {selectedPatient.patient.name?.[0]
                      ? formatHumanName(selectedPatient.patient.name[0])
                      : 'Unknown'}
                  </Text>
                  <Text size="sm" c="dimmed">
                    Queue #{selectedPatient.queueNumber} • Checked in{' '}
                    {selectedPatient.checkInTime
                      ? formatDate(selectedPatient.checkInTime)
                      : 'today'}
                  </Text>
                </div>
              </Group>
            </Card>

            <PatientSummaryPanel patient={selectedPatient.patient} compact />

            <VitalsEntry
              patient={selectedPatient.patient}
              encounter={selectedPatient.encounter}
              onSuccess={handleVitalsSuccess}
              onCancel={handleCloseModal}
            />
          </Stack>
        )}
      </Modal>
    </>
  );
}

function getWaitTime(checkInTime: string): string {
  const checkedIn = new Date(checkInTime).getTime();
  const now = Date.now();
  const diffMinutes = Math.floor((now - checkedIn) / (1000 * 60));

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const hours = Math.floor(diffMinutes / 60);
  const mins = diffMinutes % 60;
  return `${hours}h ${mins}m`;
}
