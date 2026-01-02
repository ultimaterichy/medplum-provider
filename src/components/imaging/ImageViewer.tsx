// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import type { ImagingStudy } from '@medplum/fhirtypes';
import {
  IconArrowsMaximize,
  IconDownload,
  IconExternalLink,
  IconPhoto,
  IconRefresh,
  IconZoomIn,
  IconZoomOut,
} from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';

export interface ImageViewerProps {
  /** The imaging study to display */
  readonly study?: ImagingStudy;
  /** Study UID for DICOM web access */
  readonly studyInstanceUID?: string;
  /** DICOM web endpoint URL */
  readonly dicomWebUrl?: string;
  /** Callback when viewer is closed */
  readonly onClose?: () => void;
  /** Whether to show in compact mode */
  readonly compact?: boolean;
}

/**
 * ImageViewer component - A wrapper for OHIF or similar DICOM viewers
 * 
 * This component provides a placeholder/integration point for OHIF Viewer.
 * In production, this would integrate with:
 * - OHIF Viewer (https://ohif.org/)
 * - Cornerstone.js
 * - Or other DICOM viewing libraries
 * 
 * Configuration for OHIF integration:
 * 1. Install OHIF: npm install @ohif/viewer
 * 2. Configure DICOMweb endpoint
 * 3. Pass authentication headers
 */
export function ImageViewer(props: ImageViewerProps): JSX.Element {
  const { study, studyInstanceUID, dicomWebUrl, onClose, compact } = props;

  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState<string | null>(null);

  // Get study details
  const studyUID = studyInstanceUID || study?.identifier?.find(
    (id) => id.system === 'urn:dicom:uid'
  )?.value?.replace('urn:oid:', '');

  const studyDescription = study?.description || 'Imaging Study';
  const modality = study?.modality?.[0]?.code || 'Unknown';
  const seriesCount = study?.numberOfSeries || 0;
  const instanceCount = study?.numberOfInstances || 0;

  const handleOpenInOHIF = useCallback(() => {
    if (!studyUID) {
      setError('No study UID available');
      return;
    }

    // In production, this would open OHIF viewer with the study
    // Example OHIF URL: https://viewer.ohif.org/viewer?StudyInstanceUIDs=1.2.3.4.5
    const ohifUrl = dicomWebUrl
      ? `${dicomWebUrl}/viewer?StudyInstanceUIDs=${studyUID}`
      : `https://viewer.ohif.org/viewer?StudyInstanceUIDs=${studyUID}`;

    window.open(ohifUrl, '_blank');
  }, [studyUID, dicomWebUrl]);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(200, prev + 25));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => Math.max(25, prev - 25));
  }, []);

  const handleRefresh = useCallback(() => {
    setLoading(true);
    setError(null);
    // Simulate loading
    setTimeout(() => setLoading(false), 1000);
  }, []);

  if (compact) {
    return (
      <Card withBorder padding="sm">
        <Group justify="space-between">
          <Group gap="xs">
            <IconPhoto size={20} />
            <Text size="sm" fw={500}>{studyDescription}</Text>
            <Badge size="sm">{modality}</Badge>
          </Group>
          <Button
            size="xs"
            variant="light"
            leftSection={<IconExternalLink size={14} />}
            onClick={handleOpenInOHIF}
          >
            View
          </Button>
        </Group>
      </Card>
    );
  }

  return (
    <Card shadow="sm" padding="md" radius="md" withBorder>
      <Stack gap="md">
        {/* Header */}
        <Group justify="space-between">
          <Group gap="xs">
            <IconPhoto size={24} />
            <Title order={4}>{studyDescription}</Title>
          </Group>
          <Group gap="xs">
            <Badge size="lg" variant="light">{modality}</Badge>
            {seriesCount > 0 && (
              <Badge size="sm" variant="outline">
                {seriesCount} series, {instanceCount} images
              </Badge>
            )}
          </Group>
        </Group>

        {/* Study Info */}
        {study && (
          <Card withBorder padding="sm" bg="gray.0">
            <Group justify="space-between">
              <div>
                <Text size="xs" c="dimmed">Study Date</Text>
                <Text size="sm">{study.started || '-'}</Text>
              </div>
              <div>
                <Text size="xs" c="dimmed">Accession Number</Text>
                <Text size="sm">
                  {study.identifier?.find((id) => id.type?.text === 'Accession')?.value || '-'}
                </Text>
              </div>
              <div>
                <Text size="xs" c="dimmed">Study UID</Text>
                <Text size="sm" style={{ maxWidth: 200 }} lineClamp={1}>
                  {studyUID || '-'}
                </Text>
              </div>
            </Group>
          </Card>
        )}

        {/* Viewer Area */}
        <Card
          withBorder
          padding={0}
          style={{
            minHeight: 400,
            backgroundColor: '#000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          {loading ? (
            <Loader color="white" size="lg" />
          ) : error ? (
            <Stack align="center" gap="sm">
              <Text c="red.4">{error}</Text>
              <Button variant="light" size="sm" onClick={handleRefresh}>
                Retry
              </Button>
            </Stack>
          ) : studyUID ? (
            <Stack align="center" gap="md">
              <IconPhoto size={64} color="#666" />
              <Text c="dimmed" ta="center">
                DICOM Viewer Integration
              </Text>
              <Text size="sm" c="dimmed" ta="center" maw={300}>
                Click "Open in Viewer" to view images in OHIF or compatible DICOM viewer
              </Text>
              <Button
                variant="filled"
                leftSection={<IconExternalLink size={16} />}
                onClick={handleOpenInOHIF}
              >
                Open in OHIF Viewer
              </Button>
            </Stack>
          ) : (
            <Stack align="center" gap="sm">
              <IconPhoto size={64} color="#666" />
              <Text c="dimmed">No imaging study selected</Text>
            </Stack>
          )}

          {/* Zoom indicator */}
          {studyUID && !loading && !error && (
            <Badge
              style={{ position: 'absolute', bottom: 10, right: 10 }}
              variant="filled"
              color="dark"
            >
              {zoom}%
            </Badge>
          )}
        </Card>

        {/* Toolbar */}
        <Group justify="space-between">
          <Group gap="xs">
            <Tooltip label="Zoom Out">
              <ActionIcon variant="light" onClick={handleZoomOut} disabled={!studyUID}>
                <IconZoomOut size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Zoom In">
              <ActionIcon variant="light" onClick={handleZoomIn} disabled={!studyUID}>
                <IconZoomIn size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Fullscreen">
              <ActionIcon variant="light" disabled={!studyUID}>
                <IconArrowsMaximize size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Refresh">
              <ActionIcon variant="light" onClick={handleRefresh} disabled={!studyUID}>
                <IconRefresh size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>

          <Group gap="xs">
            <Button
              variant="light"
              leftSection={<IconDownload size={16} />}
              disabled={!studyUID}
            >
              Download
            </Button>
            <Button
              variant="filled"
              leftSection={<IconExternalLink size={16} />}
              onClick={handleOpenInOHIF}
              disabled={!studyUID}
            >
              Open in OHIF
            </Button>
          </Group>
        </Group>

        {/* OHIF Integration Note */}
        <Card withBorder padding="sm" bg="blue.0">
          <Text size="xs" c="blue.8">
            <strong>Note:</strong> This viewer integrates with OHIF (Open Health Imaging Foundation) 
            for advanced DICOM viewing capabilities. Ensure your DICOMweb server is properly configured 
            for full functionality.
          </Text>
        </Card>

        {onClose && (
          <Group justify="flex-end">
            <Button variant="subtle" onClick={onClose}>
              Close
            </Button>
          </Group>
        )}
      </Stack>
    </Card>
  );
}
