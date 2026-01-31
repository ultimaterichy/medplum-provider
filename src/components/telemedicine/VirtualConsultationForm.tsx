// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Card,
  Collapse,
  Divider,
  Grid,
  Group,
  Modal,
  Paper,
  ScrollArea,
  Stack,
  Tabs,
  Text,
  Textarea,
  Title,
  Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference } from '@medplum/core';
import type { Encounter, MedicationRequest, Observation, Patient, Practitioner, ServiceRequest } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconFlask,
  IconHeartbeat,
  IconNotes,
  IconPill,
  IconRadioactive,
  IconUserShare,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import type { VideoRoomConfig } from '../../types/telemedicine';
import { ImagingOrderForm } from '../clinical/ImagingOrderForm';
import { LabOrderForm } from '../clinical/LabOrderForm';
import { PrescriptionBuilder } from '../clinical/PrescriptionBuilder';
import { ReferralForm } from '../clinical/ReferralForm';
import { VitalsEntry } from '../clinical/VitalsEntry';
import { VideoRoom } from './VideoRoom';

export interface VirtualConsultationFormProps {
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly roomConfig: VideoRoomConfig;
  readonly providerName: string;
  readonly onCallEnd: (duration: number) => void;
  readonly onConsultationComplete?: (encounter: Encounter) => void;
  readonly onError?: (error: Error) => void;
}

interface ConsultationData {
  chiefComplaint: string;
  historyOfPresentIllness: string;
  assessment: string;
  plan: string;
}

interface OrderCounts {
  vitals: number;
  prescriptions: number;
  labs: number;
  imaging: number;
  referrals: number;
}

export function VirtualConsultationForm(props: VirtualConsultationFormProps): JSX.Element {
  const { encounter, patient, roomConfig, providerName, onCallEnd, onConsultationComplete, onError } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [callEnded, setCallEnded] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [documentationExpanded, setDocumentationExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<string | null>('notes');

  const [formData, setFormData] = useState<ConsultationData>({
    chiefComplaint: '',
    historyOfPresentIllness: '',
    assessment: '',
    plan: '',
  });

  const [orderCounts, setOrderCounts] = useState<OrderCounts>({
    vitals: 0,
    prescriptions: 0,
    labs: 0,
    imaging: 0,
    referrals: 0,
  });

  const [vitalsModalOpened, { open: openVitalsModal, close: closeVitalsModal }] = useDisclosure(false);
  const [prescriptionModalOpened, { open: openPrescriptionModal, close: closePrescriptionModal }] = useDisclosure(false);
  const [labModalOpened, { open: openLabModal, close: closeLabModal }] = useDisclosure(false);
  const [imagingModalOpened, { open: openImagingModal, close: closeImagingModal }] = useDisclosure(false);
  const [referralModalOpened, { open: openReferralModal, close: closeReferralModal }] = useDisclosure(false);

  useEffect(() => {
    if (encounter.reasonCode?.[0]?.text) {
      setFormData((prev) => ({
        ...prev,
        chiefComplaint: prev.chiefComplaint || encounter.reasonCode?.[0]?.text || '',
      }));
    }
  }, [encounter]);

  const handleFieldChange = useCallback(<K extends keyof ConsultationData>(field: K, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleCallEnd = useCallback(
    (duration: number) => {
      setCallEnded(true);
      setCallDuration(duration);
      setDocumentationExpanded(true);
      onCallEnd(duration);
    },
    [onCallEnd]
  );

  const handleVitalsSuccess = useCallback(
    (observations: Observation[]) => {
      setOrderCounts((prev) => ({ ...prev, vitals: prev.vitals + observations.length }));
      closeVitalsModal();
      notifications.show({
        title: 'Vitals Recorded',
        message: `${observations.length} vital sign(s) recorded`,
        color: 'green',
      });
    },
    [closeVitalsModal]
  );

  const handlePrescriptionSuccess = useCallback(
    (prescriptions: MedicationRequest[]) => {
      setOrderCounts((prev) => ({ ...prev, prescriptions: prev.prescriptions + prescriptions.length }));
      closePrescriptionModal();
    },
    [closePrescriptionModal]
  );

  const handleLabSuccess = useCallback(
    (orders: ServiceRequest[]) => {
      setOrderCounts((prev) => ({ ...prev, labs: prev.labs + orders.length }));
      closeLabModal();
    },
    [closeLabModal]
  );

  const handleImagingSuccess = useCallback(
    (orders: ServiceRequest[]) => {
      setOrderCounts((prev) => ({ ...prev, imaging: prev.imaging + orders.length }));
      closeImagingModal();
    },
    [closeImagingModal]
  );

  const handleReferralSuccess = useCallback(
    (_referral: ServiceRequest) => {
      setOrderCounts((prev) => ({ ...prev, referrals: prev.referrals + 1 }));
      closeReferralModal();
    },
    [closeReferralModal]
  );

  const handleSaveConsultation = useCallback(async () => {
    if (!formData.chiefComplaint.trim()) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please enter the chief complaint',
        color: 'yellow',
      });
      return;
    }

    setSaving(true);
    try {
      const profile = medplum.getProfile();

      const notesSections: string[] = [];
      if (formData.chiefComplaint) {
        notesSections.push(`CHIEF COMPLAINT:\n${formData.chiefComplaint}`);
      }
      if (formData.historyOfPresentIllness) {
        notesSections.push(`HISTORY OF PRESENT ILLNESS:\n${formData.historyOfPresentIllness}`);
      }
      if (formData.assessment) {
        notesSections.push(`ASSESSMENT:\n${formData.assessment}`);
      }
      if (formData.plan) {
        notesSections.push(`PLAN:\n${formData.plan}`);
      }

      const clinicalNotesText = notesSections.join('\n\n');

      const updatedEncounter = await medplum.updateResource<Encounter>({
        ...encounter,
        status: callEnded ? 'finished' : 'in-progress',
        class: {
          system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode',
          code: 'VR',
          display: 'virtual',
        },
        reasonCode: formData.chiefComplaint ? [{ text: formData.chiefComplaint }] : encounter.reasonCode,
        participant: encounter.participant || (profile
          ? [
              {
                individual: createReference(profile as Practitioner),
                type: [
                  {
                    coding: [
                      {
                        system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationType',
                        code: 'PPRF',
                        display: 'Primary performer',
                      },
                    ],
                  },
                ],
              },
            ]
          : undefined),
        period: {
          ...encounter.period,
          end: callEnded ? new Date().toISOString() : encounter.period?.end,
        },
        extension: [
          ...(encounter.extension?.filter(
            (e) =>
              e.url !== 'https://syntelyx-emr.com/fhir/StructureDefinition/clinical-notes' &&
              e.url !== 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-duration'
          ) || []),
          {
            url: 'https://syntelyx-emr.com/fhir/StructureDefinition/clinical-notes',
            valueString: clinicalNotesText,
          },
          ...(callDuration > 0
            ? [
                {
                  url: 'https://syntelyx-emr.com/fhir/StructureDefinition/telemedicine-duration',
                  valueInteger: callDuration,
                },
              ]
            : []),
        ],
      });

      notifications.show({
        title: 'Consultation Saved',
        message: 'Virtual consultation notes saved successfully',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onConsultationComplete?.(updatedEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [formData, encounter, medplum, callEnded, callDuration, onConsultationComplete]);

  const totalOrders = orderCounts.prescriptions + orderCounts.labs + orderCounts.imaging + orderCounts.referrals;

  return (
    <>
      <Grid gutter="md">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Stack gap="md" h="100%">
            <VideoRoom
              roomUrl={roomConfig.roomUrl}
              participantName={providerName}
              participantType="provider"
              onCallEnd={handleCallEnd}
              onError={onError}
            />

            {callEnded && (
              <Card withBorder>
                <Group justify="space-between">
                  <Group gap="xs">
                    <Badge color="gray" size="lg">
                      Call Ended
                    </Badge>
                    <Text size="sm" c="dimmed">
                      Duration: {Math.floor(callDuration / 60)}:{(callDuration % 60).toString().padStart(2, '0')}
                    </Text>
                  </Group>
                  <Button onClick={handleSaveConsultation} loading={saving} disabled={!formData.chiefComplaint.trim()}>
                    Complete Consultation
                  </Button>
                </Group>
              </Card>
            )}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Card withBorder h="100%">
            <Stack gap="md">
              <Group justify="space-between">
                <Group gap="xs">
                  <IconNotes size={20} />
                  <Title order={5}>Clinical Documentation</Title>
                </Group>
                <ActionIcon variant="subtle" onClick={() => setDocumentationExpanded(!documentationExpanded)}>
                  {documentationExpanded ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
                </ActionIcon>
              </Group>

              <Collapse in={documentationExpanded}>
                <Stack gap="md">
                  <Paper withBorder p="xs">
                    <Group gap="xs" wrap="wrap">
                      <Tooltip label="Record Vitals">
                        <Button
                          variant="light"
                          size="xs"
                          leftSection={<IconHeartbeat size={14} />}
                          onClick={openVitalsModal}
                        >
                          Vitals {orderCounts.vitals > 0 && <Badge size="xs" ml={4}>{orderCounts.vitals}</Badge>}
                        </Button>
                      </Tooltip>
                      <Tooltip label="Prescribe Medications">
                        <Button
                          variant="light"
                          size="xs"
                          leftSection={<IconPill size={14} />}
                          onClick={openPrescriptionModal}
                        >
                          Rx {orderCounts.prescriptions > 0 && <Badge size="xs" ml={4}>{orderCounts.prescriptions}</Badge>}
                        </Button>
                      </Tooltip>
                      <Tooltip label="Order Labs">
                        <Button variant="light" size="xs" leftSection={<IconFlask size={14} />} onClick={openLabModal}>
                          Labs {orderCounts.labs > 0 && <Badge size="xs" ml={4}>{orderCounts.labs}</Badge>}
                        </Button>
                      </Tooltip>
                      <Tooltip label="Order Imaging">
                        <Button
                          variant="light"
                          size="xs"
                          leftSection={<IconRadioactive size={14} />}
                          onClick={openImagingModal}
                        >
                          Imaging {orderCounts.imaging > 0 && <Badge size="xs" ml={4}>{orderCounts.imaging}</Badge>}
                        </Button>
                      </Tooltip>
                      <Tooltip label="Create Referral">
                        <Button
                          variant="light"
                          size="xs"
                          leftSection={<IconUserShare size={14} />}
                          onClick={openReferralModal}
                        >
                          Refer {orderCounts.referrals > 0 && <Badge size="xs" ml={4}>{orderCounts.referrals}</Badge>}
                        </Button>
                      </Tooltip>
                    </Group>
                    {totalOrders > 0 && (
                      <Badge color="green" size="sm" mt="xs">
                        {totalOrders} order{totalOrders !== 1 ? 's' : ''} placed
                      </Badge>
                    )}
                  </Paper>

                  <Divider />

                  <ScrollArea h={400} offsetScrollbars>
                    <Tabs value={activeTab} onChange={setActiveTab}>
                      <Tabs.List>
                        <Tabs.Tab value="notes" size="xs">
                          SOAP Notes
                        </Tabs.Tab>
                      </Tabs.List>

                      <Tabs.Panel value="notes" pt="xs">
                        <Stack gap="sm">
                          <Textarea
                            label="Chief Complaint"
                            placeholder="Patient's primary reason for visit"
                            value={formData.chiefComplaint}
                            onChange={(e) => handleFieldChange('chiefComplaint', e.target.value)}
                            minRows={2}
                            required
                            size="sm"
                          />

                          <Textarea
                            label="History of Present Illness"
                            placeholder="Onset, duration, character, associated symptoms..."
                            value={formData.historyOfPresentIllness}
                            onChange={(e) => handleFieldChange('historyOfPresentIllness', e.target.value)}
                            minRows={3}
                            size="sm"
                          />

                          <Textarea
                            label="Assessment"
                            placeholder="Working diagnosis, differential..."
                            value={formData.assessment}
                            onChange={(e) => handleFieldChange('assessment', e.target.value)}
                            minRows={2}
                            size="sm"
                          />

                          <Textarea
                            label="Plan"
                            placeholder="Treatment plan, follow-up..."
                            value={formData.plan}
                            onChange={(e) => handleFieldChange('plan', e.target.value)}
                            minRows={2}
                            size="sm"
                          />
                        </Stack>
                      </Tabs.Panel>
                    </Tabs>
                  </ScrollArea>

                  <Divider />

                  <Group justify="flex-end">
                    <Button
                      size="sm"
                      onClick={handleSaveConsultation}
                      loading={saving}
                      disabled={!formData.chiefComplaint.trim()}
                    >
                      Save Notes
                    </Button>
                  </Group>
                </Stack>
              </Collapse>
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>

      <Modal opened={vitalsModalOpened} onClose={closeVitalsModal} title="Record Patient-Reported Vitals" size="lg">
        <VitalsEntry patient={patient} encounter={encounter} onSuccess={handleVitalsSuccess} onCancel={closeVitalsModal} />
      </Modal>

      <Modal opened={prescriptionModalOpened} onClose={closePrescriptionModal} title="Prescribe Medications" size="xl">
        <PrescriptionBuilder
          patient={patient}
          encounter={encounter}
          onSuccess={handlePrescriptionSuccess}
          onCancel={closePrescriptionModal}
        />
      </Modal>

      <Modal opened={labModalOpened} onClose={closeLabModal} title="Order Laboratory Tests" size="lg">
        <LabOrderForm patient={patient} encounter={encounter} onSuccess={handleLabSuccess} onCancel={closeLabModal} />
      </Modal>

      <Modal opened={imagingModalOpened} onClose={closeImagingModal} title="Order Imaging Studies" size="lg">
        <ImagingOrderForm patient={patient} encounter={encounter} onSuccess={handleImagingSuccess} onCancel={closeImagingModal} />
      </Modal>

      <Modal opened={referralModalOpened} onClose={closeReferralModal} title="Create Referral" size="lg">
        <ReferralForm patient={patient} encounter={encounter} onSuccess={handleReferralSuccess} onCancel={closeReferralModal} />
      </Modal>
    </>
  );
}
