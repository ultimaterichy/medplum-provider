// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Tabs, Title } from '@mantine/core';
import type { Encounter, Patient } from '@medplum/fhirtypes';
import { IconBed, IconBuildingHospital, IconClipboardList, IconLogout, IconUserPlus } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AdmissionForm } from '../../components/inpatient/AdmissionForm';
import { BedManagement } from '../../components/inpatient/BedManagement';
import { DischargeForm } from '../../components/inpatient/DischargeForm';
import { NursingStation } from '../../components/inpatient/NursingStation';
import { WardDashboard } from '../../components/inpatient/WardDashboard';

type InpatientTab = 'ward' | 'beds' | 'admission' | 'nursing' | 'discharge';

export function InpatientPage(): JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as InpatientTab) || 'ward';

  // For discharge form that needs patient/encounter selection
  const [selectedEncounterForDischarge, setSelectedEncounterForDischarge] = useState<Encounter | undefined>();
  const [selectedPatientForDischarge, setSelectedPatientForDischarge] = useState<Patient | undefined>();

  const handleTabChange = useCallback(
    (value: string | null) => {
      if (value) {
        setSearchParams({ tab: value });
      }
    },
    [setSearchParams]
  );

  const handlePatientSelect = useCallback(
    (encounter: Encounter, patient: Patient) => {
      // Navigate to patient encounter page
      if (patient?.id && encounter?.id) {
        navigate(`/Patient/${patient.id}/Encounter/${encounter.id}`);
      }
    },
    [navigate]
  );

  const handleAdmissionSuccess = useCallback(
    (encounter: Encounter) => {
      // Switch to ward view after successful admission
      setSearchParams({ tab: 'ward' });
      // Optionally navigate to the encounter
      if (encounter.subject?.reference?.startsWith('Patient/')) {
        const patientId = encounter.subject.reference.replace('Patient/', '');
        navigate(`/Patient/${patientId}/Encounter/${encounter.id}`);
      }
    },
    [navigate, setSearchParams]
  );

  const handleDischargePatientSelect = useCallback((encounter: Encounter, patient: Patient) => {
    setSelectedEncounterForDischarge(encounter);
    setSelectedPatientForDischarge(patient);
  }, []);

  const handleDischargeSuccess = useCallback(() => {
    setSelectedEncounterForDischarge(undefined);
    setSelectedPatientForDischarge(undefined);
    setSearchParams({ tab: 'ward' });
  }, [setSearchParams]);

  return (
    <Box p="md" style={{ minHeight: '100%' }}>
      <Title order={2} mb="lg">
        Inpatient Management
      </Title>

      <Tabs value={activeTab} onChange={handleTabChange}>
        <Tabs.List mb="md">
          <Tabs.Tab value="ward" leftSection={<IconBuildingHospital size={16} />}>
            Ward Dashboard
          </Tabs.Tab>
          <Tabs.Tab value="beds" leftSection={<IconBed size={16} />}>
            Bed Management
          </Tabs.Tab>
          <Tabs.Tab value="admission" leftSection={<IconUserPlus size={16} />}>
            Admission
          </Tabs.Tab>
          <Tabs.Tab value="nursing" leftSection={<IconClipboardList size={16} />}>
            Nursing Station
          </Tabs.Tab>
          <Tabs.Tab value="discharge" leftSection={<IconLogout size={16} />}>
            Discharge
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="ward">
          <WardDashboard title="Ward Overview" onPatientSelect={handlePatientSelect} />
        </Tabs.Panel>

        <Tabs.Panel value="beds">
          <BedManagement title="Bed Status & Availability" />
        </Tabs.Panel>

        <Tabs.Panel value="admission">
          <AdmissionForm onSuccess={handleAdmissionSuccess} onCancel={() => setSearchParams({ tab: 'ward' })} />
        </Tabs.Panel>

        <Tabs.Panel value="nursing">
          <NursingStation title="Nursing Station" />
        </Tabs.Panel>

        <Tabs.Panel value="discharge">
          {selectedEncounterForDischarge && selectedPatientForDischarge ? (
            <DischargeForm
              encounter={selectedEncounterForDischarge}
              patient={selectedPatientForDischarge}
              onSuccess={handleDischargeSuccess}
              onCancel={() => {
                setSelectedEncounterForDischarge(undefined);
                setSelectedPatientForDischarge(undefined);
              }}
            />
          ) : (
            <WardDashboard
              title="Select Patient for Discharge"
              onPatientSelect={handleDischargePatientSelect}
            />
          )}
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}
