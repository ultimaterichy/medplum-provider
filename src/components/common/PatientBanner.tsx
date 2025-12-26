// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Badge, Card, Group, Stack, Text } from '@mantine/core';
import { calculateAgeString, formatHumanName } from '@medplum/core';
import type { AllergyIntolerance, Coverage, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconAlertTriangle, IconShieldCheck, IconUser } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { JSX } from 'react';

export interface PatientBannerProps {
  /** The patient to display */
  readonly patient: Patient;
  /** Whether to show allergies warning */
  readonly showAllergies?: boolean;
  /** Whether to show insurance status */
  readonly showInsurance?: boolean;
  /** Optional click handler */
  readonly onClick?: () => void;
}

export function PatientBanner(props: PatientBannerProps): JSX.Element {
  const { patient, showAllergies = true, showInsurance = true, onClick } = props;

  const medplum = useMedplum();
  const [allergies, setAllergies] = useState<AllergyIntolerance[]>([]);
  const [coverage, setCoverage] = useState<Coverage | undefined>();

  useEffect(() => {
    if (!patient.id) return;

    // Fetch allergies if needed
    if (showAllergies) {
      medplum
        .searchResources('AllergyIntolerance', {
          patient: `Patient/${patient.id}`,
          'clinical-status': 'active',
          _count: '5',
        })
        .then(setAllergies)
        .catch(console.error);
    }

    // Fetch active coverage if needed
    if (showInsurance) {
      medplum
        .searchResources('Coverage', {
          beneficiary: `Patient/${patient.id}`,
          status: 'active',
          _count: '1',
        })
        .then((results) => setCoverage(results[0]))
        .catch(console.error);
    }
  }, [patient.id, medplum, showAllergies, showInsurance]);

  const name = patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown Patient';
  const mrn = patient.identifier?.find((id) => id.system?.includes('mrn'))?.value || patient.id;
  const age = patient.birthDate ? calculateAgeString(patient.birthDate) : 'Unknown age';
  const gender = patient.gender ? patient.gender.charAt(0).toUpperCase() + patient.gender.slice(1) : 'Unknown';
  const phone = patient.telecom?.find((t) => t.system === 'phone')?.value;

  const hasAllergies = allergies.length > 0;
  const hasInsurance = !!coverage;

  return (
    <Card
      shadow="sm"
      padding="md"
      radius="md"
      withBorder
      style={{ cursor: onClick ? 'pointer' : 'default' }}
      onClick={onClick}
    >
      <Group justify="space-between" wrap="nowrap">
        <Group wrap="nowrap">
          <IconUser size={40} stroke={1.5} />
          <Stack gap={2}>
            <Group gap="xs">
              <Text fw={600} size="lg">
                {name}
              </Text>
              <Badge variant="light" size="sm">
                MRN: {mrn}
              </Badge>
            </Group>
            <Text size="sm" c="dimmed">
              {age} | {gender}
              {phone && ` | ${phone}`}
            </Text>
          </Stack>
        </Group>

        <Group gap="xs">
          {showAllergies && hasAllergies && (
            <Badge color="red" leftSection={<IconAlertTriangle size={14} />}>
              {allergies.length} {allergies.length === 1 ? 'Allergy' : 'Allergies'}
            </Badge>
          )}

          {showInsurance && (
            <Badge
              color={hasInsurance ? 'green' : 'gray'}
              leftSection={<IconShieldCheck size={14} />}
              variant={hasInsurance ? 'filled' : 'outline'}
            >
              {hasInsurance ? coverage?.payor?.[0]?.display || 'Insured' : 'No Insurance'}
            </Badge>
          )}
        </Group>
      </Group>
    </Card>
  );
}
