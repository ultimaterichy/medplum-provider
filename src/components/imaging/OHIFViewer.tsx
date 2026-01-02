// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Card, Group, Loader, NativeSelect, Stack, Text } from '@mantine/core';
import { useMedplum } from '@medplum/react';
import { IconAlertCircle } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { DICOM_CONFIG, VIEWING_PRESETS, type ViewingPreset } from '../../config/constants';

export interface OHIFViewerProps {
  readonly studyInstanceUID: string;
  readonly seriesInstanceUID?: string;
  readonly height?: number | string;
  readonly onError?: (error: string) => void;
}

export function OHIFViewer(props: OHIFViewerProps): JSX.Element {
  const { studyInstanceUID, seriesInstanceUID, height = 600, onError } = props;

  const _medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<ViewingPreset>('CT_SOFT_TISSUE');

  const viewerUrl = useMemo(() => {
    const baseUrl = DICOM_CONFIG.OHIF_VIEWER_URL;
    const dicomWebUrl = DICOM_CONFIG.DICOMWEB_URL;

    const params = new URLSearchParams();
    params.set('StudyInstanceUIDs', studyInstanceUID);

    if (seriesInstanceUID) {
      params.set('SeriesInstanceUID', seriesInstanceUID);
    }

    if (dicomWebUrl) {
      params.set('datasources', JSON.stringify([{
        friendlyName: 'Hospital PACS',
        namespace: '@ohif/extension-default.dataSourcesModule.dicomweb',
        sourceName: 'dicomweb',
        configuration: {
          name: 'DCM4CHEE',
          wadoUriRoot: `${dicomWebUrl}/wado`,
          qidoRoot: `${dicomWebUrl}/dicom-web`,
          wadoRoot: `${dicomWebUrl}/dicom-web`,
          qidoSupportsIncludeField: true,
          supportsReject: false,
          imageRendering: 'wadors',
          thumbnailRendering: 'wadors',
          enableStudyLazyLoad: true,
          supportsFuzzyMatching: true,
          supportsWildcard: true,
        },
      }]));
    }

    return `${baseUrl}/viewer?${params.toString()}`;
  }, [studyInstanceUID, seriesInstanceUID]);

  const handleIframeLoad = useCallback(() => {
    setLoading(false);
  }, []);

  const handleIframeError = useCallback(() => {
    const errorMsg = 'Failed to load OHIF viewer. Please check your network connection.';
    setError(errorMsg);
    setLoading(false);
    onError?.(errorMsg);
  }, [onError]);

  useEffect(() => {
    setLoading(true);
    setError(null);
  }, [studyInstanceUID]);

  const presetOptions = Object.keys(VIEWING_PRESETS).map((key) => ({
    value: key,
    label: key.replace(/_/g, ' '),
  }));

  if (!DICOM_CONFIG.USE_EMBEDDED_VIEWER) {
    return (
      <Card withBorder padding="lg">
        <Stack align="center" gap="md">
          <Text c="dimmed">Embedded OHIF viewer is disabled.</Text>
          <Text size="sm">
            Enable by setting <code>VITE_USE_EMBEDDED_VIEWER=true</code>
          </Text>
          <a href={viewerUrl} target="_blank" rel="noopener noreferrer">
            Open in external OHIF viewer
          </a>
        </Stack>
      </Card>
    );
  }

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Text size="sm" fw={500}>DICOM Viewer</Text>
        <NativeSelect
          size="xs"
          value={selectedPreset}
          onChange={(e) => setSelectedPreset(e.target.value as ViewingPreset)}
          data={presetOptions}
          style={{ width: 150 }}
        />
      </Group>

      <Box
        style={{
          position: 'relative',
          height: typeof height === 'number' ? `${height}px` : height,
          backgroundColor: '#000',
          borderRadius: 8,
          overflow: 'hidden',
        }}
      >
        {loading && (
          <Box
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 10,
            }}
          >
            <Stack align="center" gap="sm">
              <Loader color="white" size="lg" />
              <Text c="white" size="sm">Loading DICOM viewer...</Text>
            </Stack>
          </Box>
        )}

        {error ? (
          <Box
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Stack align="center" gap="sm">
              <IconAlertCircle size={48} color="var(--mantine-color-red-5)" />
              <Text c="red.4">{error}</Text>
            </Stack>
          </Box>
        ) : (
          <iframe
            src={viewerUrl}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              opacity: loading ? 0 : 1,
              transition: 'opacity 0.3s ease',
            }}
            title="OHIF DICOM Viewer"
            onLoad={handleIframeLoad}
            onError={handleIframeError}
            allow="fullscreen"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
          />
        )}
      </Box>

      <Text size="xs" c="dimmed">
        Study: {studyInstanceUID}
        {seriesInstanceUID && ` | Series: ${seriesInstanceUID}`}
      </Text>
    </Stack>
  );
}
