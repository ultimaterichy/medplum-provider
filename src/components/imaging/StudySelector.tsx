// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Badge, Card, Group, Loader, ScrollArea, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import type { ImagingStudy, Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconPhoto, IconSearch } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

export interface StudySelectorProps {
  readonly patient?: Patient;
  readonly onStudySelect: (study: ImagingStudy) => void;
  readonly selectedStudyId?: string;
}

export function StudySelector(props: StudySelectorProps): JSX.Element {
  const { patient, onStudySelect, selectedStudyId } = props;

  const medplum = useMedplum();
  const [loading, setLoading] = useState(false);
  const [studies, setStudies] = useState<ImagingStudy[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  const loadStudies = useCallback(async () => {
    if (!patient?.id) return;

    setLoading(true);
    try {
      const results = await medplum.searchResources('ImagingStudy', {
        subject: `Patient/${patient.id}`,
        _sort: '-started',
        _count: '50',
      });
      setStudies(results);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum, patient?.id]);

  useEffect(() => {
    loadStudies();
  }, [loadStudies]);

  const filteredStudies = studies.filter((study) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      study.description?.toLowerCase().includes(term) ||
      study.modality?.some((m) => m.code?.toLowerCase().includes(term)) ||
      study.identifier?.some((id) => id.value?.toLowerCase().includes(term))
    );
  });

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString('en-NG', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  if (loading) {
    return (
      <Stack align="center" gap="md" py="xl">
        <Loader size="lg" />
        <Text c="dimmed">Loading imaging studies...</Text>
      </Stack>
    );
  }

  if (studies.length === 0) {
    return (
      <Card withBorder padding="xl">
        <Stack align="center" gap="sm">
          <IconPhoto size={48} color="var(--mantine-color-gray-5)" />
          <Text c="dimmed">No imaging studies found</Text>
          {patient && <Text size="sm" c="dimmed">Patient: {patient.id}</Text>}
        </Stack>
      </Card>
    );
  }

  return (
    <Stack gap="md">
      <TextInput
        placeholder="Search studies..."
        leftSection={<IconSearch size={16} />}
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
      />

      <ScrollArea h={400}>
        <Stack gap="xs">
          {filteredStudies.map((study) => {
            const isSelected = study.id === selectedStudyId;
            const modalities = study.modality?.map((m) => m.code).join(', ') || 'Unknown';

            return (
              <UnstyledButton
                key={study.id}
                onClick={() => onStudySelect(study)}
                style={{ width: '100%' }}
              >
                <Card
                  withBorder
                  padding="sm"
                  style={{
                    cursor: 'pointer',
                    borderColor: isSelected ? 'var(--mantine-color-blue-5)' : undefined,
                    backgroundColor: isSelected ? 'var(--mantine-color-blue-0)' : undefined,
                  }}
                >
                  <Group justify="space-between" wrap="nowrap">
                    <Stack gap={2} style={{ flex: 1 }}>
                      <Group gap="xs">
                        <IconPhoto size={16} />
                        <Text size="sm" fw={500} lineClamp={1}>
                          {study.description || 'Imaging Study'}
                        </Text>
                      </Group>
                      <Group gap="xs">
                        <Text size="xs" c="dimmed">
                          {formatDate(study.started)}
                        </Text>
                        <Text size="xs" c="dimmed">•</Text>
                        <Text size="xs" c="dimmed">
                          {study.numberOfSeries || 0} series, {study.numberOfInstances || 0} images
                        </Text>
                      </Group>
                    </Stack>
                    <Badge size="sm" variant={isSelected ? 'filled' : 'light'}>
                      {modalities}
                    </Badge>
                  </Group>
                </Card>
              </UnstyledButton>
            );
          })}
        </Stack>
      </ScrollArea>

      <Text size="xs" c="dimmed">
        {filteredStudies.length} of {studies.length} studies
      </Text>
    </Stack>
  );
}
