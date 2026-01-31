// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import {
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NativeSelect,
  Skeleton,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { createReference, formatDate, formatHumanName } from '@medplum/core';
import type { Claim, Coverage, Encounter, Organization, Patient, Reference } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import {
  IconCheck,
  IconFileInvoice,
  IconPlus,
  IconSearch,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { showErrorNotification } from '../../utils/notifications';

import { DataTable, DataTableColumn } from '../common/DataTable';

interface ClaimWithDetails {
  claim: Claim;
  patient?: Patient;
  coverage?: Coverage;
}

const CLAIM_STATUS_COLORS: Record<string, string> = {
  draft: 'gray',
  active: 'blue',
  cancelled: 'red',
  'entered-in-error': 'red',
};

export function InsuranceClaims(): JSX.Element {
  const medplum = useMedplum();
  const [loading, setLoading] = useState(true);
  const [claims, setClaims] = useState<ClaimWithDetails[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createModalOpened, { open: openCreateModal, close: closeCreateModal }] = useDisclosure(false);
  const [processing, setProcessing] = useState(false);

  // Create claim form state
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [patientResults, setPatientResults] = useState<Patient[]>([]);
  const [patientCoverage, setPatientCoverage] = useState<Coverage | null>(null);
  const [patientEncounters, setPatientEncounters] = useState<Encounter[]>([]);
  const [selectedEncounter, setSelectedEncounter] = useState<Encounter | null>(null);
  const [claimAmount, setClaimAmount] = useState('');
  const [claimNotes, setClaimNotes] = useState('');

  // Load claims
  const loadClaims = useCallback(async () => {
    setLoading(true);
    try {
      const claimList = await medplum.searchResources('Claim', {
        _sort: '-created',
        _count: '100',
      });

      const claimsWithDetails: ClaimWithDetails[] = await Promise.all(
        claimList.map(async (claim) => {
          const patientId = claim.patient?.reference?.split('/')[1];
          const coverageRef = claim.insurance?.[0]?.coverage?.reference;
          const coverageId = coverageRef?.split('/')[1];

          const [patient, coverage] = await Promise.all([
            patientId ? medplum.readResource('Patient', patientId).catch(() => undefined) : undefined,
            coverageId ? medplum.readResource('Coverage', coverageId).catch(() => undefined) : undefined,
          ]);

          return { claim, patient, coverage };
        })
      );

      setClaims(claimsWithDetails);
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setLoading(false);
    }
  }, [medplum]);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  // Filter claims
  const filteredClaims = useMemo(() => {
    let filtered = claims;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((c) => {
        const patientName = c.patient?.name?.[0]
          ? formatHumanName(c.patient.name[0]).toLowerCase()
          : '';
        const claimId = (c.claim.identifier?.[0]?.value || '').toLowerCase();
        return patientName.includes(term) || claimId.includes(term);
      });
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((c) => c.claim.status === statusFilter);
    }

    return filtered;
  }, [claims, searchTerm, statusFilter]);

  // Search patients
  const handlePatientSearch = useCallback(async (term: string) => {
    setPatientSearch(term);
    if (term.length < 2) {
      setPatientResults([]);
      return;
    }

    try {
      const patients = await medplum.searchResources('Patient', {
        name: term,
        _count: '5',
      });
      setPatientResults(patients);
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  // Select patient and load coverage/encounters
  const handleSelectPatient = useCallback(async (patient: Patient) => {
    setSelectedPatient(patient);
    setPatientResults([]);
    setPatientSearch(patient.name?.[0] ? formatHumanName(patient.name[0]) : '');

    try {
      const [coverages, encounters] = await Promise.all([
        medplum.searchResources('Coverage', {
          beneficiary: `Patient/${patient.id}`,
          status: 'active',
          _count: '1',
        }),
        medplum.searchResources('Encounter', {
          patient: `Patient/${patient.id}`,
          _sort: '-date',
          _count: '10',
        }),
      ]);

      setPatientCoverage(coverages[0] || null);
      setPatientEncounters(encounters);
    } catch (error) {
      showErrorNotification(error);
    }
  }, [medplum]);

  // Generate claim number
  const generateClaimNumber = useCallback(() => {
    const date = new Date();
    const dateStr = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
    const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
    return `CLM-${dateStr}-${random}`;
  }, []);

  // Create claim
  const handleCreateClaim = useCallback(async () => {
    if (!selectedPatient || !patientCoverage || !claimAmount) {
      notifications.show({
        title: 'Missing Information',
        message: 'Please ensure patient has active coverage and enter claim amount',
        color: 'yellow',
      });
      return;
    }

    setProcessing(true);
    try {
      const now = new Date().toISOString();
      const claimNumber = generateClaimNumber();

      const claim: Claim = {
        resourceType: 'Claim',
        status: 'active',
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/claim-type',
              code: 'institutional',
              display: 'Institutional',
            },
          ],
        },
        use: 'claim',
        patient: createReference(selectedPatient),
        created: now,
        insurer: patientCoverage.payor?.[0] as Reference<Organization>,
        provider: {
          reference: 'Organization/hospital', // Would be the actual organization
        },
        priority: {
          coding: [
            {
              code: 'normal',
            },
          ],
        },
        insurance: [
          {
            sequence: 1,
            focal: true,
            coverage: createReference(patientCoverage),
          },
        ],
        total: {
          value: parseFloat(claimAmount),
          currency: 'NGN',
        },
        identifier: [
          {
            system: 'https://syntelyx-emr.com/claim-number',
            value: claimNumber,
          },
        ],
        supportingInfo: claimNotes
          ? [
              {
                sequence: 1,
                category: {
                  coding: [
                    {
                      system: 'http://terminology.hl7.org/CodeSystem/claiminformationcategory',
                      code: 'info',
                    },
                  ],
                },
                valueString: claimNotes,
              },
            ]
          : undefined,
      };

      await medplum.createResource(claim);

      notifications.show({
        title: 'Claim Created',
        message: `Claim ${claimNumber} has been submitted`,
        color: 'green',
        icon: <IconCheck size={16} />,
      });

      closeCreateModal();
      loadClaims();

      // Reset form
      setSelectedPatient(null);
      setPatientCoverage(null);
      setPatientEncounters([]);
      setSelectedEncounter(null);
      setClaimAmount('');
      setClaimNotes('');
      setPatientSearch('');
    } catch (error) {
      showErrorNotification(error);
    } finally {
      setProcessing(false);
    }
  }, [selectedPatient, patientCoverage, claimAmount, claimNotes, generateClaimNumber, medplum, closeCreateModal, loadClaims]);

  const columns: DataTableColumn<ClaimWithDetails>[] = useMemo(
    () => [
      {
        key: 'claimNumber',
        label: 'Claim #',
        sortable: true,
        render: (item: ClaimWithDetails) => (
          <Text size="sm" fw={500}>
            {item.claim.identifier?.[0]?.value || item.claim.id?.slice(0, 8)}
          </Text>
        ),
      },
      {
        key: 'patient',
        label: 'Patient',
        sortable: true,
        render: (item: ClaimWithDetails) => (
          <Text size="sm">
            {item.patient?.name?.[0] ? formatHumanName(item.patient.name[0]) : 'Unknown'}
          </Text>
        ),
      },
      {
        key: 'insurance',
        label: 'Insurance',
        render: (item: ClaimWithDetails) => (
          <Text size="sm">
            {item.coverage?.payor?.[0]?.display || item.claim.insurer?.display || 'Unknown'}
          </Text>
        ),
      },
      {
        key: 'date',
        label: 'Date',
        sortable: true,
        render: (item: ClaimWithDetails) => <Text size="sm">{item.claim.created ? formatDate(item.claim.created) : '-'}</Text>,
      },
      {
        key: 'amount',
        label: 'Amount',
        sortable: true,
        render: (item: ClaimWithDetails) => (
          <Text size="sm" fw={500}>
            ₦{(item.claim.total?.value || 0).toLocaleString()}
          </Text>
        ),
      },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (item: ClaimWithDetails) => (
          <Badge
            size="sm"
            color={CLAIM_STATUS_COLORS[item.claim.status || 'draft']}
            variant="light"
          >
            {item.claim.status}
          </Badge>
        ),
      },
    ],
    []
  );

  if (loading) {
    return (
      <Stack gap="sm">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} height={50} />
        ))}
      </Stack>
    );
  }

  return (
    <>
      <Stack gap="md">
        <Title order={4}>Insurance Claims</Title>

        {/* Filters */}
        <Group>
          <TextInput
            placeholder="Search by patient or claim #..."
            leftSection={<IconSearch size={16} />}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ flex: 1 }}
          />
          <NativeSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            data={[
              { value: 'all', label: 'All Status' },
              { value: 'active', label: 'Active' },
              { value: 'draft', label: 'Draft' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
            style={{ width: 150 }}
          />
        </Group>

        {/* Claims Table */}
        <DataTable
          data={filteredClaims}
          columns={columns}
          keyExtractor={(item) => item.claim.id!}
          loading={loading}
          onNewClick={openCreateModal}
          newButtonLabel="New Claim"
          onRefresh={loadClaims}
          emptyMessage="No insurance claims found"
        />
      </Stack>

      {/* Create Claim Modal */}
      <Modal
        opened={createModalOpened}
        onClose={closeCreateModal}
        title="Create Insurance Claim"
        size="lg"
      >
        <Stack gap="md">
          {/* Patient Search */}
          <div style={{ position: 'relative' }}>
            <TextInput
              label="Patient"
              placeholder="Search patient..."
              value={patientSearch}
              onChange={(e) => handlePatientSearch(e.target.value)}
              required
            />
            {patientResults.length > 0 && (
              <Card
                withBorder
                padding="xs"
                style={{
                  position: 'absolute',
                  zIndex: 100,
                  width: '100%',
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {patientResults.map((patient) => (
                  <Button
                    key={patient.id}
                    variant="subtle"
                    fullWidth
                    justify="flex-start"
                    onClick={() => handleSelectPatient(patient)}
                  >
                    {patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown'}
                  </Button>
                ))}
              </Card>
            )}
          </div>

          {/* Coverage Info */}
          {selectedPatient && (
            <>
              {patientCoverage ? (
                <Card withBorder padding="sm" bg="green.0">
                  <Group justify="space-between">
                    <div>
                      <Text size="xs" c="dimmed">Insurance Provider</Text>
                      <Text fw={500}>
                        {patientCoverage.payor?.[0]?.display || 'Unknown Provider'}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">Policy Number</Text>
                      <Text fw={500}>
                        {patientCoverage.identifier?.[0]?.value || '-'}
                      </Text>
                    </div>
                    <Badge color="green">Active</Badge>
                  </Group>
                </Card>
              ) : (
                <Card withBorder padding="sm" bg="red.0">
                  <Text size="sm" c="red.8">
                    No active insurance coverage found for this patient
                  </Text>
                </Card>
              )}

              {/* Encounter Selection */}
              {patientEncounters.length > 0 && (
                <NativeSelect
                  label="Related Encounter (Optional)"
                  value={selectedEncounter?.id || ''}
                  onChange={(e) => {
                    const enc = patientEncounters.find((en) => en.id === e.target.value);
                    setSelectedEncounter(enc || null);
                  }}
                  data={[
                    { value: '', label: 'Select encounter...' },
                    ...patientEncounters.map((enc) => ({
                      value: enc.id!,
                      label: `${enc.class?.display || 'Visit'} - ${enc.period?.start ? formatDate(enc.period.start) : 'Today'}`,
                    })),
                  ]}
                />
              )}

              <TextInput
                label="Claim Amount (₦)"
                placeholder="Enter claim amount"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                required
              />

              <Textarea
                label="Supporting Notes"
                placeholder="Additional information for the claim..."
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                rows={3}
              />
            </>
          )}

          <Group justify="flex-end" mt="md">
            <Button variant="subtle" onClick={closeCreateModal}>
              Cancel
            </Button>
            <Button
              leftSection={<IconFileInvoice size={16} />}
              onClick={handleCreateClaim}
              loading={processing}
              disabled={!patientCoverage}
            >
              Submit Claim
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
