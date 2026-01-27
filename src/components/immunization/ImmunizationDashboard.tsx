// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Card,
  Grid,
  Group,
  Loader,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import type { Immunization, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertTriangle, IconCalendarCheck, IconNeedle, IconPackage, IconVaccine } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { PatientSearch } from '../common/PatientSearch';
import { ImmunizationRecord } from './ImmunizationRecord';
import { ImmunizationSchedule } from './ImmunizationSchedule';
import { VaccineAdministration } from './VaccineAdministration';
import { VaccineInventory } from './VaccineInventory';

export function ImmunizationDashboard(): JSX.Element {
  const medplum = useMedplum();

  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [recentImmunizations, setRecentImmunizations] = useState<Immunization[]>([]);
  const [stats, setStats] = useState({ today: 0, week: 0, overdue: 0 });
  const [loading, setLoading] = useState(true);

  const [adminModalOpened, { open: openAdminModal, close: closeAdminModal }] = useDisclosure(false);
  const [activeTab, setActiveTab] = useState<string | null>('dashboard');

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const today = dayjs().startOf('day').toISOString();
      const weekAgo = dayjs().subtract(7, 'days').startOf('day').toISOString();

      const [todayImms, weekImms] = await Promise.all([
        medplum.searchResources('Immunization', {
          date: `ge${today}`,
          _count: '100',
        }),
        medplum.searchResources('Immunization', {
          date: `ge${weekAgo}`,
          _sort: '-date',
          _count: '20',
        }),
      ]);

      setStats({
        today: todayImms.length,
        week: weekImms.length,
        overdue: 0,
      });

      setRecentImmunizations(weekImms.slice(0, 10));
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  const handlePatientSelect = useCallback((patient: Patient) => {
    setSelectedPatient(patient);
  }, []);

  const handleAdminSuccess = useCallback(
    (immunization: Immunization) => {
      closeAdminModal();
      loadDashboardData();
      if (selectedPatient) {
        setSelectedPatient({ ...selectedPatient });
      }
    },
    [closeAdminModal, loadDashboardData, selectedPatient]
  );

  if (loading && !selectedPatient) {
    return (
      <Stack align="center" py="xl">
        <Loader size="lg" />
        <Text>Loading immunization dashboard...</Text>
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Group gap="xs">
          <IconVaccine size={28} />
          <Title order={2}>Immunization Management</Title>
        </Group>
      </Group>

      <Tabs value={activeTab} onChange={setActiveTab}>
        <Tabs.List>
          <Tabs.Tab value="dashboard" leftSection={<IconVaccine size={16} />}>
            Dashboard
          </Tabs.Tab>
          <Tabs.Tab value="inventory" leftSection={<IconPackage size={16} />}>
            Vaccine Inventory
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="dashboard" pt="md">
          <Stack gap="md">
            <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
        <Paper withBorder p="md" radius="md">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" tt="uppercase">
                Today
              </Text>
              <Text size="xl" fw={700}>
                {stats.today}
              </Text>
            </div>
            <IconNeedle size={32} color="var(--mantine-color-blue-6)" />
          </Group>
          <Text size="xs" c="dimmed" mt="xs">
            Vaccines administered today
          </Text>
        </Paper>

        <Paper withBorder p="md" radius="md">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" tt="uppercase">
                This Week
              </Text>
              <Text size="xl" fw={700}>
                {stats.week}
              </Text>
            </div>
            <IconCalendarCheck size={32} color="var(--mantine-color-green-6)" />
          </Group>
          <Text size="xs" c="dimmed" mt="xs">
            Vaccines this week
          </Text>
        </Paper>

        <Paper withBorder p="md" radius="md">
          <Group justify="space-between">
            <div>
              <Text size="xs" c="dimmed" tt="uppercase">
                Overdue Alerts
              </Text>
              <Text size="xl" fw={700} c={stats.overdue > 0 ? 'red' : undefined}>
                {stats.overdue}
              </Text>
            </div>
            <IconAlertTriangle size={32} color="var(--mantine-color-red-6)" />
          </Group>
          <Text size="xs" c="dimmed" mt="xs">
            Patients with overdue vaccines
          </Text>
        </Paper>
      </SimpleGrid>

      <Grid>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Card withBorder h="100%">
            <Title order={5} mb="md">
              Patient Lookup
            </Title>
            <PatientSearch onSelect={handlePatientSelect} />

            {selectedPatient && (
              <Paper withBorder p="sm" mt="md" radius="md" bg="blue.0">
                <Text size="sm" fw={500}>
                  {selectedPatient.name?.[0]?.given?.join(' ')} {selectedPatient.name?.[0]?.family}
                </Text>
                <Text size="xs" c="dimmed">
                  DOB: {selectedPatient.birthDate ? dayjs(selectedPatient.birthDate).format('DD MMM YYYY') : 'Unknown'}
                </Text>
              </Paper>
            )}
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          <Card withBorder h="100%">
            <Title order={5} mb="md">
              Recent Immunizations
            </Title>
            <Table striped highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Date</Table.Th>
                  <Table.Th>Patient</Table.Th>
                  <Table.Th>Vaccine</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {recentImmunizations.map((imm) => (
                  <Table.Tr key={imm.id}>
                    <Table.Td>
                      {imm.occurrenceDateTime ? dayjs(imm.occurrenceDateTime).format('DD MMM HH:mm') : '-'}
                    </Table.Td>
                    <Table.Td>{imm.patient?.display || 'Unknown'}</Table.Td>
                    <Table.Td>{imm.vaccineCode?.text || imm.vaccineCode?.coding?.[0]?.display || 'Unknown'}</Table.Td>
                    <Table.Td>
                      <Badge color={imm.status === 'completed' ? 'green' : 'gray'} size="sm">
                        {imm.status}
                      </Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {recentImmunizations.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={4}>
                      <Text ta="center" c="dimmed" py="md">
                        No recent immunizations
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Card>
        </Grid.Col>
      </Grid>

      {selectedPatient && (
        <>
          <ImmunizationSchedule patient={selectedPatient} />
          <ImmunizationRecord patient={selectedPatient} onAdminister={openAdminModal} />
        </>
      )}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="inventory" pt="md">
          <VaccineInventory />
        </Tabs.Panel>
      </Tabs>

      <Modal opened={adminModalOpened} onClose={closeAdminModal} title="Administer Vaccine" size="lg">
        {selectedPatient && <VaccineAdministration patient={selectedPatient} onSuccess={handleAdminSuccess} onCancel={closeAdminModal} />}
      </Modal>
    </Stack>
  );
}
