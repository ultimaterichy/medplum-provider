// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Button,
  Card,
  Checkbox,
  Divider,
  Grid,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference } from '@medplum/core';
import type { Encounter, Immunization, Patient, Practitioner } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconNeedle } from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import {
  ADMINISTRATION_ROUTES,
  BODY_SITES,
  CVX_SYSTEM,
  NIGERIA_NPI_VACCINES,
  OPTIONAL_VACCINES,
  type VaccineDefinition,
} from '../../types/immunization';

export interface VaccineAdministrationProps {
  readonly patient: Patient;
  readonly encounter?: Encounter;
  readonly onSuccess?: (immunization: Immunization) => void;
  readonly onCancel?: () => void;
}

interface AdministrationFormData {
  vaccineCode: string;
  lotNumber: string;
  expirationDate: string;
  site: string;
  route: string;
  doseQuantity: number;
  doseUnit: string;
  doseNumber: number;
  notes: string;
  hasReaction: boolean;
  reactionDetails: string;
}

const ALL_VACCINES = [...NIGERIA_NPI_VACCINES, ...OPTIONAL_VACCINES];

export function VaccineAdministration(props: VaccineAdministrationProps): JSX.Element {
  const { patient, encounter, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<AdministrationFormData>({
    vaccineCode: '',
    lotNumber: '',
    expirationDate: '',
    site: '',
    route: '',
    doseQuantity: 0.5,
    doseUnit: 'mL',
    doseNumber: 1,
    notes: '',
    hasReaction: false,
    reactionDetails: '',
  });

  const selectedVaccine = ALL_VACCINES.find((v) => v.cvxCode === formData.vaccineCode);

  const handleVaccineChange = useCallback((value: string | null) => {
    if (!value) return;
    const vaccine = ALL_VACCINES.find((v) => v.cvxCode === value);
    setFormData((prev) => ({
      ...prev,
      vaccineCode: value,
      route: vaccine?.route || prev.route,
    }));
  }, []);

  const handleFieldChange = useCallback(
    <K extends keyof AdministrationFormData>(field: K, value: AdministrationFormData[K]) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const handleSubmit = useCallback(async () => {
    if (!formData.vaccineCode) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please select a vaccine',
        color: 'yellow',
      });
      return;
    }

    if (!formData.site || !formData.route) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please select administration site and route',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const profile = medplum.getProfile();
      const vaccine = ALL_VACCINES.find((v) => v.cvxCode === formData.vaccineCode);

      const immunization: Immunization = {
        resourceType: 'Immunization',
        status: 'completed',
        vaccineCode: {
          coding: [
            {
              system: CVX_SYSTEM,
              code: formData.vaccineCode,
              display: vaccine?.name || 'Unknown Vaccine',
            },
          ],
          text: vaccine?.name,
        },
        patient: createReference(patient),
        encounter: encounter ? createReference(encounter) : undefined,
        occurrenceDateTime: new Date().toISOString(),
        lotNumber: formData.lotNumber || undefined,
        expirationDate: formData.expirationDate || undefined,
        site: formData.site
          ? {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-ActSite',
                  code: formData.site,
                  display: BODY_SITES.find((s) => s.code === formData.site)?.display,
                },
              ],
            }
          : undefined,
        route: formData.route
          ? {
              coding: [
                {
                  system: 'http://terminology.hl7.org/CodeSystem/v3-RouteOfAdministration',
                  code: formData.route,
                  display: ADMINISTRATION_ROUTES.find((r) => r.code === formData.route)?.display,
                },
              ],
            }
          : undefined,
        doseQuantity: {
          value: formData.doseQuantity,
          unit: formData.doseUnit,
          system: 'http://unitsofmeasure.org',
          code: formData.doseUnit,
        },
        performer: profile
          ? [
              {
                function: {
                  coding: [
                    {
                      system: 'http://terminology.hl7.org/CodeSystem/v2-0443',
                      code: 'AP',
                      display: 'Administering Provider',
                    },
                  ],
                },
                actor: createReference(profile as Practitioner),
              },
            ]
          : undefined,
        protocolApplied: [
          {
            doseNumberPositiveInt: formData.doseNumber,
            seriesDosesPositiveInt: vaccine?.doseSeries,
          },
        ],
        note: formData.notes ? [{ text: formData.notes }] : undefined,
        reaction: formData.hasReaction
          ? [
              {
                date: new Date().toISOString(),
                detail: { display: formData.reactionDetails },
              },
            ]
          : undefined,
      };

      const result = await medplum.createResource(immunization);

      notifications.show({
        title: 'Vaccine Administered',
        message: `${vaccine?.name} has been recorded successfully`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(result);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [formData, patient, encounter, medplum, onSuccess]);

  const vaccineOptions = ALL_VACCINES.map((v) => ({
    value: v.cvxCode,
    label: `${v.name} (${v.shortName})`,
    group: NIGERIA_NPI_VACCINES.includes(v) ? 'NPI Schedule' : 'Optional Vaccines',
  }));

  const siteOptions = BODY_SITES.map((s) => ({ value: s.code, label: s.display }));
  const routeOptions = ADMINISTRATION_ROUTES.map((r) => ({ value: r.code, label: r.display }));

  return (
    <Card withBorder>
      <Stack gap="md">
        <Group gap="xs">
          <IconNeedle size={24} />
          <Title order={4}>Administer Vaccine</Title>
        </Group>

        <Divider />

        <Grid>
          <Grid.Col span={12}>
            <Select
              label="Vaccine"
              placeholder="Select vaccine"
              data={vaccineOptions}
              value={formData.vaccineCode}
              onChange={handleVaccineChange}
              searchable
              required
            />
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 6 }}>
            <TextInput
              label="Lot Number"
              placeholder="Enter lot number"
              value={formData.lotNumber}
              onChange={(e) => handleFieldChange('lotNumber', e.currentTarget.value)}
            />
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 6 }}>
            <TextInput
              type="date"
              label="Expiration Date"
              value={formData.expirationDate}
              onChange={(e) => handleFieldChange('expirationDate', e.currentTarget.value)}
            />
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 6 }}>
            <Select
              label="Administration Site"
              placeholder="Select site"
              data={siteOptions}
              value={formData.site}
              onChange={(v) => handleFieldChange('site', v || '')}
              required
            />
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 6 }}>
            <Select
              label="Route"
              placeholder="Select route"
              data={routeOptions}
              value={formData.route}
              onChange={(v) => handleFieldChange('route', v || '')}
              required
            />
          </Grid.Col>

          <Grid.Col span={{ base: 6, md: 4 }}>
            <NumberInput
              label="Dose Quantity"
              value={formData.doseQuantity}
              onChange={(v) => handleFieldChange('doseQuantity', Number(v) || 0.5)}
              min={0.1}
              max={10}
              step={0.1}
              decimalScale={2}
            />
          </Grid.Col>

          <Grid.Col span={{ base: 6, md: 4 }}>
            <Select
              label="Dose Unit"
              data={[
                { value: 'mL', label: 'mL' },
                { value: 'drops', label: 'drops' },
              ]}
              value={formData.doseUnit}
              onChange={(v) => handleFieldChange('doseUnit', v || 'mL')}
            />
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 4 }}>
            <NumberInput
              label="Dose Number"
              description={selectedVaccine ? `Series of ${selectedVaccine.doseSeries}` : ''}
              value={formData.doseNumber}
              onChange={(v) => handleFieldChange('doseNumber', Number(v) || 1)}
              min={1}
              max={10}
            />
          </Grid.Col>

          <Grid.Col span={12}>
            <Textarea
              label="Notes"
              placeholder="Any additional notes about the administration"
              value={formData.notes}
              onChange={(e) => handleFieldChange('notes', e.currentTarget.value)}
              minRows={2}
            />
          </Grid.Col>

          <Grid.Col span={12}>
            <Checkbox
              label="Adverse reaction observed"
              checked={formData.hasReaction}
              onChange={(e) => handleFieldChange('hasReaction', e.currentTarget.checked)}
              color="red"
            />
          </Grid.Col>

          {formData.hasReaction && (
            <Grid.Col span={12}>
              <Textarea
                label="Reaction Details"
                placeholder="Describe the adverse reaction"
                value={formData.reactionDetails}
                onChange={(e) => handleFieldChange('reactionDetails', e.currentTarget.value)}
                minRows={2}
                required
              />
            </Grid.Col>
          )}
        </Grid>

        <Divider />

        <Group justify="flex-end">
          {onCancel && (
            <Button variant="subtle" onClick={onCancel} disabled={saving}>
              Cancel
            </Button>
          )}
          <Button onClick={handleSubmit} loading={saving} disabled={!formData.vaccineCode}>
            Record Administration
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
