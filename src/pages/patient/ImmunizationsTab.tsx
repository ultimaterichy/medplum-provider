// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Button, Group, Modal, Stack, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import type { Immunization, Patient } from '@medplum/fhirtypes';
import { Loading } from '@medplum/react';
import { IconVaccine } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { usePatient } from '../../hooks/usePatient';
import { ImmunizationRecord, ImmunizationSchedule, VaccineAdministration } from '../../components/immunization';

export function ImmunizationsTab(): JSX.Element {
  const patient = usePatient();
  const [adminModalOpened, { open: openAdminModal, close: closeAdminModal }] = useDisclosure(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const handleAdminSuccess = useCallback(
    (_immunization: Immunization) => {
      closeAdminModal();
      setRefreshKey((k) => k + 1);
    },
    [closeAdminModal]
  );

  if (!patient) {
    return <Loading />;
  }

  return (
    <Stack gap="md" p="md">
      <Group justify="space-between">
        <Group gap="xs">
          <IconVaccine size={24} />
          <Title order={3}>Immunization Record</Title>
        </Group>
        <Button leftSection={<IconVaccine size={16} />} onClick={openAdminModal}>
          Administer Vaccine
        </Button>
      </Group>

      <ImmunizationSchedule key={`schedule-${refreshKey}`} patient={patient} />

      <ImmunizationRecord key={`record-${refreshKey}`} patient={patient} onAdminister={openAdminModal} />

      <Modal opened={adminModalOpened} onClose={closeAdminModal} title="Administer Vaccine" size="lg">
        <VaccineAdministration patient={patient} onSuccess={handleAdminSuccess} onCancel={closeAdminModal} />
      </Modal>
    </Stack>
  );
}
