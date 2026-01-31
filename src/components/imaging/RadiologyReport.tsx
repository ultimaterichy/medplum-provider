// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Divider,
  Group,
  NativeSelect,
  Stack,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { createReference, formatHumanName } from '@medplum/core';
import type {
  DiagnosticReport,
  ImagingStudy,
  Patient,
  Practitioner,
  ServiceRequest,
} from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconCheck, IconFileDescription } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

interface ImagingOrderWithDetails {
  order: ServiceRequest;
  patient?: Patient;
  requester?: Practitioner;
  study?: ImagingStudy;
  report?: DiagnosticReport;
}

export interface RadiologyReportProps {
  /** The imaging order to report on */
  readonly order: ImagingOrderWithDetails;
  /** Callback when report is saved */
  readonly onSuccess?: () => void;
  /** Callback when cancelled */
  readonly onCancel?: () => void;
}

const CONCLUSION_TEMPLATES = [
  { value: '', label: 'Select a template (optional)' },
  { value: 'normal', label: 'Normal Study' },
  { value: 'abnormal', label: 'Abnormal Findings' },
  { value: 'followup', label: 'Recommend Follow-up' },
  { value: 'urgent', label: 'Urgent Findings' },
];

const CONCLUSION_TEXTS: Record<string, string> = {
  normal: 'No significant abnormality detected. Normal study.',
  abnormal: 'Abnormal findings as described above. Clinical correlation recommended.',
  followup: 'Findings noted as described. Recommend follow-up imaging in 3-6 months.',
  urgent: 'URGENT: Critical findings as described. Immediate clinical attention required.',
};

export function RadiologyReport(props: RadiologyReportProps): JSX.Element {
  const { order, onSuccess, onCancel } = props;
  const medplum = useMedplum();
  const existingReport = order.report;

  const getExtensionValue = (url: string): string => {
    const ext = existingReport?.extension?.find((e) => e.url === url);
    return ext?.valueString || '';
  };

  const [saving, setSaving] = useState(false);
  const [technique, setTechnique] = useState(() => getExtensionValue('https://syntelyx-emr.com/fhir/StructureDefinition/radiology-technique'));
  const [findings, setFindings] = useState(() => getExtensionValue('https://syntelyx-emr.com/fhir/StructureDefinition/radiology-findings'));
  const [impression, setImpression] = useState(() => existingReport?.conclusion || '');
  const [recommendations, setRecommendations] = useState(() => getExtensionValue('https://syntelyx-emr.com/fhir/StructureDefinition/radiology-recommendations'));
  const [status, setStatus] = useState<'preliminary' | 'final'>(() => (existingReport?.status === 'final' ? 'final' : 'preliminary'));
  const [template, setTemplate] = useState(() => existingReport?.conclusionCode?.[0]?.coding?.[0]?.code || '');

  const handleTemplateChange = useCallback((value: string) => {
    setTemplate(value);
    if (value && CONCLUSION_TEXTS[value]) {
      setImpression(CONCLUSION_TEXTS[value]);
    }
  }, []);

  const handleSave = useCallback(async () => {
    if (!findings.trim()) {
      notifications.show({
        title: 'Missing Findings',
        message: 'Please enter findings for the report',
        color: 'yellow',
      });
      return;
    }

    if (!impression.trim()) {
      notifications.show({
        title: 'Missing Impression',
        message: 'Please enter an impression/conclusion',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const profile = medplum.getProfile();
      const patientRef = order.patient ? createReference(order.patient) : undefined;

      const reportText = [
        technique ? `TECHNIQUE:\n${technique}\n` : '',
        `FINDINGS:\n${findings}\n`,
        `IMPRESSION:\n${impression}`,
        recommendations ? `\nRECOMMENDATIONS:\n${recommendations}` : '',
      ].filter(Boolean).join('\n');

      const reportData: DiagnosticReport = {
        resourceType: 'DiagnosticReport',
        ...(existingReport?.id && { id: existingReport.id }),
        ...(existingReport?.meta && { meta: existingReport.meta }),
        status,
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/v2-0074',
                code: 'RAD',
                display: 'Radiology',
              },
            ],
          },
        ],
        code: order.order.code || { text: 'Imaging Report' },
        subject: patientRef,
        effectiveDateTime: existingReport?.effectiveDateTime || now,
        issued: now,
        performer: profile
          ? [createReference(profile as Practitioner)]
          : existingReport?.performer,
        basedOn: [createReference(order.order)],
        imagingStudy: order.study ? [createReference(order.study)] : undefined,
        conclusion: impression,
        conclusionCode: template ? [
          {
            coding: [
              {
                system: 'https://syntelyx-emr.com/radiology-conclusion',
                code: template,
                display: CONCLUSION_TEMPLATES.find(t => t.value === template)?.label,
              },
            ],
          },
        ] : undefined,
        presentedForm: [
          {
            contentType: 'text/plain',
            data: btoa(unescape(encodeURIComponent(reportText))),
          },
        ],
        extension: [
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/radiology-technique',
            valueString: technique,
          },
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/radiology-findings',
            valueString: findings,
          },
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/radiology-recommendations',
            valueString: recommendations,
          },
        ],
      };

      if (existingReport?.id) {
        await medplum.updateResource(reportData);
      } else {
        await medplum.createResource(reportData);
      }

      // Update ServiceRequest status if final
      if (status === 'final') {
        await medplum.updateResource({
          ...order.order,
          status: 'completed',
        });
      }

      notifications.show({
        title: 'Report Saved',
        message: status === 'preliminary'
          ? 'Report saved as preliminary'
          : 'Report finalized and released',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.();
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [order, existingReport, technique, findings, impression, recommendations, status, template, medplum, onSuccess]);

  const isUrgent = template === 'urgent';

  return (
    <Stack gap="md">
      {/* Header */}
      <Group justify="space-between">
        <Group gap="xs">
          <IconFileDescription size={24} />
          <Title order={4}>Radiology Report</Title>
        </Group>
        <Badge
          color={order.order.priority === 'stat' ? 'red' : 'blue'}
          size="lg"
        >
          {order.order.priority?.toUpperCase() || 'ROUTINE'}
        </Badge>
      </Group>

      {/* Study Info */}
      <Card withBorder padding="sm" bg="gray.0">
        <Group justify="space-between">
          <div>
            <Text size="sm" fw={500}>
              {order.patient?.name?.[0]
                ? formatHumanName(order.patient.name[0])
                : 'Unknown Patient'}
            </Text>
            <Text size="xs" c="dimmed">
              MRN: {order.patient?.identifier?.find((i) => i.system?.includes('mrn'))?.value ||
                order.patient?.id?.slice(0, 8)}
            </Text>
          </div>
          <div style={{ textAlign: 'right' }}>
            <Text size="sm">{order.order.code?.text || 'Imaging Study'}</Text>
            <Text size="xs" c="dimmed">
              {order.order.bodySite?.[0]?.text || order.order.bodySite?.[0]?.coding?.[0]?.display || '-'}
            </Text>
          </div>
        </Group>
      </Card>

      {/* Clinical Indication */}
      {order.order.reasonCode?.[0]?.text && (
        <Card withBorder padding="sm">
          <Text size="xs" c="dimmed" mb={4}>Clinical Indication</Text>
          <Text size="sm">{order.order.reasonCode[0].text}</Text>
        </Card>
      )}

      <Divider label="Report" labelPosition="left" />

      {/* Technique */}
      <Textarea
        label="Technique"
        placeholder="Describe the imaging technique used..."
        value={technique}
        onChange={(e) => setTechnique(e.target.value)}
        rows={2}
      />

      {/* Findings */}
      <Textarea
        label="Findings"
        placeholder="Describe the imaging findings..."
        value={findings}
        onChange={(e) => setFindings(e.target.value)}
        rows={6}
        required
      />

      {/* Conclusion Template */}
      <NativeSelect
        label="Conclusion Template"
        value={template}
        onChange={(e) => handleTemplateChange(e.target.value)}
        data={CONCLUSION_TEMPLATES}
      />

      {/* Impression */}
      <Textarea
        label="Impression / Conclusion"
        placeholder="Enter the impression or conclusion..."
        value={impression}
        onChange={(e) => setImpression(e.target.value)}
        rows={3}
        required
        styles={isUrgent ? {
          input: { borderColor: 'var(--mantine-color-red-6)', backgroundColor: 'var(--mantine-color-red-0)' },
        } : undefined}
      />

      {/* Recommendations */}
      <Textarea
        label="Recommendations"
        placeholder="Any follow-up recommendations..."
        value={recommendations}
        onChange={(e) => setRecommendations(e.target.value)}
        rows={2}
      />

      {/* Status Selection */}
      <NativeSelect
        label="Report Status"
        description="Preliminary reports may require validation before release"
        value={status}
        onChange={(e) => setStatus(e.target.value as 'preliminary' | 'final')}
        data={[
          { value: 'preliminary', label: 'Preliminary (Pending Review)' },
          { value: 'final', label: 'Final (Release to Clinician)' },
        ]}
      />

      {/* Warning for urgent findings */}
      {isUrgent && (
        <Card withBorder padding="sm" bg="red.0">
          <Text size="sm" c="red.8" fw={500}>
            ⚠️ URGENT FINDINGS: Ensure the ordering physician is immediately notified of these critical findings.
          </Text>
        </Card>
      )}

      {/* Actions */}
      <Group justify="flex-end" mt="md">
        {onCancel && (
          <Button variant="subtle" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button
          onClick={handleSave}
          loading={saving}
          color={isUrgent ? 'red' : 'blue'}
        >
          {status === 'preliminary' ? 'Save as Preliminary' : 'Finalize Report'}
        </Button>
      </Group>
    </Stack>
  );
}
