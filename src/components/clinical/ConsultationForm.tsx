// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Accordion,
  Badge,
  Button,
  Card,
  Divider,
  Group,
  Modal,
  Stack,
  Tabs,
  Text,
  Textarea,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference } from '@medplum/core';
import type { Encounter, MedicationRequest, Observation, Patient, Practitioner, ServiceRequest } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconClipboardHeart,
  IconFlask,
  IconHeartbeat,
  IconNotes,
  IconPill,
  IconRadioactive,
  IconStethoscope,
  IconUserShare,
} from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';
import { PatientBanner } from '../common/PatientBanner';
import { ImagingOrderForm } from './ImagingOrderForm';
import { LabOrderForm } from './LabOrderForm';
import { PrescriptionBuilder } from './PrescriptionBuilder';
import { ReferralForm } from './ReferralForm';
import { VitalsEntry } from './VitalsEntry';

export interface ConsultationFormProps {
  readonly encounter: Encounter;
  readonly patient: Patient;
  readonly onSuccess?: (encounter: Encounter) => void;
  readonly onCancel?: () => void;
}

interface ConsultationData {
  chiefComplaint: string;
  historyOfPresentIllness: string;
  physicalExamination: string;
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

export function ConsultationForm(props: ConsultationFormProps): JSX.Element {
  const { encounter, patient, onSuccess, onCancel } = props;
  const medplum = useMedplum();

  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<string | null>('notes');
  const [formData, setFormData] = useState<ConsultationData>({
    chiefComplaint: '',
    historyOfPresentIllness: '',
    physicalExamination: '',
    assessment: '',
    plan: '',
  });

  // Track orders created during this consultation
  const [orderCounts, setOrderCounts] = useState<OrderCounts>({
    vitals: 0,
    prescriptions: 0,
    labs: 0,
    imaging: 0,
    referrals: 0,
  });

  // Modal states
  const [vitalsModalOpened, { open: openVitalsModal, close: closeVitalsModal }] = useDisclosure(false);
  const [prescriptionModalOpened, { open: openPrescriptionModal, close: closePrescriptionModal }] = useDisclosure(false);
  const [labModalOpened, { open: openLabModal, close: closeLabModal }] = useDisclosure(false);
  const [imagingModalOpened, { open: openImagingModal, close: closeImagingModal }] = useDisclosure(false);
  const [referralModalOpened, { open: openReferralModal, close: closeReferralModal }] = useDisclosure(false);

  useEffect(() => {
    const CLINICAL_NOTES_URL = 'https://syntelyx-emr.com/fhir/StructureDefinition/clinical-notes';
    const clinicalNotesExt = encounter.extension?.find((e) => e.url === CLINICAL_NOTES_URL);

    if (clinicalNotesExt?.valueString) {
      const text = clinicalNotesExt.valueString;
      const parsed: Partial<ConsultationData> = {};

      const sectionHeaders: Array<{ key: keyof ConsultationData; header: string }> = [
        { key: 'chiefComplaint', header: 'CHIEF COMPLAINT:' },
        { key: 'historyOfPresentIllness', header: 'HISTORY OF PRESENT ILLNESS:' },
        { key: 'physicalExamination', header: 'PHYSICAL EXAMINATION:' },
        { key: 'assessment', header: 'ASSESSMENT:' },
        { key: 'plan', header: 'PLAN:' },
      ];

      for (let i = 0; i < sectionHeaders.length; i++) {
        const { key, header } = sectionHeaders[i];
        const startIdx = text.indexOf(header);
        if (startIdx === -1) continue;

        const contentStart = startIdx + header.length;
        let endIdx = text.length;

        for (let j = i + 1; j < sectionHeaders.length; j++) {
          const nextSectionIdx = text.indexOf(sectionHeaders[j].header);
          if (nextSectionIdx !== -1) {
            endIdx = nextSectionIdx;
            break;
          }
        }

        const content = text.slice(contentStart, endIdx).trim();
        if (content) {
          parsed[key] = content;
        }
      }

      setFormData((prev) => ({ ...prev, ...parsed }));
    } else if (encounter.reasonCode?.[0]?.text) {
      setFormData((prev) => ({
        ...prev,
        chiefComplaint: prev.chiefComplaint || encounter.reasonCode?.[0]?.text || '',
      }));
    }
  }, [encounter]);

  useEffect(() => {
    if (!encounter.id) return;

    const encounterRef = `Encounter/${encounter.id}`;

    Promise.all([
      medplum.searchResources('Observation', { encounter: encounterRef, _count: '100' }),
      medplum.searchResources('MedicationRequest', { encounter: encounterRef, _count: '100' }),
      medplum.searchResources('ServiceRequest', { encounter: encounterRef, category: 'laboratory', _count: '100' }),
      medplum.searchResources('ServiceRequest', { encounter: encounterRef, category: 'radiology', _count: '100' }),
      medplum.searchResources('ServiceRequest', { encounter: encounterRef, category: 'consultation', _count: '100' }),
    ])
      .then(([vitals, prescriptions, labs, imaging, referrals]) => {
        setOrderCounts({
          vitals: vitals.length,
          prescriptions: prescriptions.length,
          labs: labs.length,
          imaging: imaging.length,
          referrals: referrals.length,
        });
      })
      .catch(showErrorNotification);
  }, [medplum, encounter.id]);

  const handleFieldChange = useCallback(<K extends keyof ConsultationData>(field: K, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  // Handlers for order completions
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

      // Build clinical notes text
      const notesSections: string[] = [];

      if (formData.chiefComplaint) {
        notesSections.push(`CHIEF COMPLAINT:\n${formData.chiefComplaint}`);
      }
      if (formData.historyOfPresentIllness) {
        notesSections.push(`HISTORY OF PRESENT ILLNESS:\n${formData.historyOfPresentIllness}`);
      }
      if (formData.physicalExamination) {
        notesSections.push(`PHYSICAL EXAMINATION:\n${formData.physicalExamination}`);
      }
      if (formData.assessment) {
        notesSections.push(`ASSESSMENT:\n${formData.assessment}`);
      }
      if (formData.plan) {
        notesSections.push(`PLAN:\n${formData.plan}`);
      }

      const clinicalNotesText = notesSections.join('\n\n');

      // Update encounter with notes
      const updatedEncounter = await medplum.updateResource<Encounter>({
        ...encounter,
        reasonCode: formData.chiefComplaint
          ? [{ text: formData.chiefComplaint }]
          : encounter.reasonCode,
        participant: encounter.participant || (profile ? [
          {
            individual: createReference(profile as Practitioner),
            type: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/v3-ParticipationType', code: 'PPRF', display: 'Primary performer' }] }],
          },
        ] : undefined),
      });

      // Create a clinical note as a DocumentReference or just store in encounter extension
      // For simplicity, we'll add notes as an extension
      if (clinicalNotesText) {
        await medplum.updateResource<Encounter>({
          ...updatedEncounter,
          extension: [
            ...(updatedEncounter.extension?.filter(
              (e) => e.url !== 'https://syntelyx-emr.com/fhir/StructureDefinition/clinical-notes'
            ) || []),
            {
              url: 'https://syntelyx-emr.com/fhir/StructureDefinition/clinical-notes',
              valueString: clinicalNotesText,
            },
          ],
        });
      }

      notifications.show({
        title: 'Consultation Saved',
        message: 'Clinical notes have been saved successfully',
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      onSuccess?.(updatedEncounter);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setSaving(false);
    }
  }, [formData, encounter, medplum, onSuccess]);

  const totalOrders = orderCounts.prescriptions + orderCounts.labs + orderCounts.imaging + orderCounts.referrals;

  return (
    <>
      <Stack gap="md">
        {/* Patient Banner */}
        <PatientBanner patient={patient} showAllergies showInsurance />

        {/* Quick Actions Bar */}
        <Card shadow="sm" padding="sm" radius="md" withBorder>
          <Group justify="space-between">
            <Group gap="xs">
              <Text size="sm" fw={500}>Quick Actions:</Text>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconHeartbeat size={14} />}
                onClick={openVitalsModal}
              >
                Vitals {orderCounts.vitals > 0 && <Badge size="xs" ml={4}>{orderCounts.vitals}</Badge>}
              </Button>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconPill size={14} />}
                onClick={openPrescriptionModal}
              >
                Prescribe {orderCounts.prescriptions > 0 && <Badge size="xs" ml={4}>{orderCounts.prescriptions}</Badge>}
              </Button>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconFlask size={14} />}
                onClick={openLabModal}
              >
                Labs {orderCounts.labs > 0 && <Badge size="xs" ml={4}>{orderCounts.labs}</Badge>}
              </Button>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconRadioactive size={14} />}
                onClick={openImagingModal}
              >
                Imaging {orderCounts.imaging > 0 && <Badge size="xs" ml={4}>{orderCounts.imaging}</Badge>}
              </Button>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconUserShare size={14} />}
                onClick={openReferralModal}
              >
                Refer {orderCounts.referrals > 0 && <Badge size="xs" ml={4}>{orderCounts.referrals}</Badge>}
              </Button>
            </Group>
            {totalOrders > 0 && (
              <Badge color="green" size="lg">
                {totalOrders} order{totalOrders !== 1 ? 's' : ''} placed
              </Badge>
            )}
          </Group>
        </Card>

        {/* Main Consultation Form */}
        <Card shadow="sm" padding="md" radius="md" withBorder>
          <Stack gap="md">
            <Group justify="space-between">
              <Group gap="xs">
                <IconStethoscope size={24} />
                <Title order={4}>Clinical Documentation</Title>
              </Group>
            </Group>

            <Tabs value={activeTab} onChange={setActiveTab}>
              <Tabs.List>
                <Tabs.Tab value="notes" leftSection={<IconNotes size={14} />}>
                  SOAP Notes
                </Tabs.Tab>
                <Tabs.Tab value="structured" leftSection={<IconClipboardHeart size={14} />}>
                  Structured
                </Tabs.Tab>
              </Tabs.List>

              <Tabs.Panel value="notes" pt="md">
                <Stack gap="md">
                  <Textarea
                    label="Chief Complaint"
                    description="Patient's primary reason for visit"
                    placeholder="e.g., Fever and cough for 3 days"
                    value={formData.chiefComplaint}
                    onChange={(e) => handleFieldChange('chiefComplaint', e.target.value)}
                    minRows={2}
                    required
                  />

                  <Textarea
                    label="History of Present Illness (HPI)"
                    description="Detailed narrative of the patient's symptoms"
                    placeholder="Onset, location, duration, character, aggravating/relieving factors, associated symptoms..."
                    value={formData.historyOfPresentIllness}
                    onChange={(e) => handleFieldChange('historyOfPresentIllness', e.target.value)}
                    minRows={4}
                  />

                  <Textarea
                    label="Physical Examination"
                    description="Findings from physical examination"
                    placeholder="General appearance, vital signs, system-specific findings..."
                    value={formData.physicalExamination}
                    onChange={(e) => handleFieldChange('physicalExamination', e.target.value)}
                    minRows={4}
                  />

                  <Textarea
                    label="Assessment / Diagnosis"
                    description="Clinical impression and differential diagnoses"
                    placeholder="Working diagnosis, differential diagnoses..."
                    value={formData.assessment}
                    onChange={(e) => handleFieldChange('assessment', e.target.value)}
                    minRows={3}
                  />

                  <Textarea
                    label="Plan"
                    description="Treatment plan and follow-up"
                    placeholder="Medications, investigations, referrals, follow-up instructions..."
                    value={formData.plan}
                    onChange={(e) => handleFieldChange('plan', e.target.value)}
                    minRows={3}
                  />
                </Stack>
              </Tabs.Panel>

              <Tabs.Panel value="structured" pt="md">
                <Accordion variant="contained">
                  <Accordion.Item value="vitals">
                    <Accordion.Control icon={<IconHeartbeat size={18} />}>
                      Vital Signs
                      {orderCounts.vitals > 0 && (
                        <Badge ml="xs" size="sm" color="green">
                          {orderCounts.vitals} recorded
                        </Badge>
                      )}
                    </Accordion.Control>
                    <Accordion.Panel>
                      <VitalsEntry patient={patient} encounter={encounter} onSuccess={handleVitalsSuccess} compact />
                    </Accordion.Panel>
                  </Accordion.Item>

                  <Accordion.Item value="prescriptions">
                    <Accordion.Control icon={<IconPill size={18} />}>
                      Prescriptions
                      {orderCounts.prescriptions > 0 && (
                        <Badge ml="xs" size="sm" color="green">
                          {orderCounts.prescriptions} ordered
                        </Badge>
                      )}
                    </Accordion.Control>
                    <Accordion.Panel>
                      <PrescriptionBuilder
                        patient={patient}
                        encounter={encounter}
                        onSuccess={handlePrescriptionSuccess}
                        compact
                      />
                    </Accordion.Panel>
                  </Accordion.Item>

                  <Accordion.Item value="labs">
                    <Accordion.Control icon={<IconFlask size={18} />}>
                      Laboratory Orders
                      {orderCounts.labs > 0 && (
                        <Badge ml="xs" size="sm" color="green">
                          {orderCounts.labs} ordered
                        </Badge>
                      )}
                    </Accordion.Control>
                    <Accordion.Panel>
                      <LabOrderForm patient={patient} encounter={encounter} onSuccess={handleLabSuccess} compact />
                    </Accordion.Panel>
                  </Accordion.Item>

                  <Accordion.Item value="imaging">
                    <Accordion.Control icon={<IconRadioactive size={18} />}>
                      Imaging Orders
                      {orderCounts.imaging > 0 && (
                        <Badge ml="xs" size="sm" color="green">
                          {orderCounts.imaging} ordered
                        </Badge>
                      )}
                    </Accordion.Control>
                    <Accordion.Panel>
                      <ImagingOrderForm patient={patient} encounter={encounter} onSuccess={handleImagingSuccess} compact />
                    </Accordion.Panel>
                  </Accordion.Item>

                  <Accordion.Item value="referrals">
                    <Accordion.Control icon={<IconUserShare size={18} />}>
                      Referrals
                      {orderCounts.referrals > 0 && (
                        <Badge ml="xs" size="sm" color="green">
                          {orderCounts.referrals} created
                        </Badge>
                      )}
                    </Accordion.Control>
                    <Accordion.Panel>
                      <ReferralForm patient={patient} encounter={encounter} onSuccess={handleReferralSuccess} compact />
                    </Accordion.Panel>
                  </Accordion.Item>
                </Accordion>
              </Tabs.Panel>
            </Tabs>

            <Divider />

            {/* Save Actions */}
            <Group justify="flex-end">
              {onCancel && (
                <Button variant="subtle" onClick={onCancel} disabled={saving}>
                  Cancel
                </Button>
              )}
              <Button onClick={handleSaveConsultation} loading={saving} disabled={!formData.chiefComplaint.trim()}>
                Save Consultation
              </Button>
            </Group>
          </Stack>
        </Card>
      </Stack>

      {/* Modals for Quick Actions */}
      <Modal opened={vitalsModalOpened} onClose={closeVitalsModal} title="Record Vital Signs" size="lg">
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
