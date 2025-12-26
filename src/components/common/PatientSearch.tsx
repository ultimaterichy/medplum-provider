// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Autocomplete, Loader } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { formatHumanName } from '@medplum/core';
import type { Patient } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { IconSearch } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { JSX } from 'react';

export interface PatientSearchProps {
  /** Callback when a patient is selected */
  readonly onSelect: (patient: Patient) => void;
  /** Placeholder text for the search input */
  readonly placeholder?: string;
  /** Label for the input */
  readonly label?: string;
  /** Whether the input is disabled */
  readonly disabled?: boolean;
  /** Whether to clear the input after selection */
  readonly clearOnSelect?: boolean;
}

export function PatientSearch(props: PatientSearchProps): JSX.Element {
  const { onSelect, placeholder = 'Search by name, MRN, or phone...', label, disabled, clearOnSelect = false } = props;

  const medplum = useMedplum();
  const [searchValue, setSearchValue] = useState('');
  const [debouncedSearch] = useDebouncedValue(searchValue, 300);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<string[]>([]);

  // Store patients in a ref for lookup
  const patientsRef = useRef<Map<string, Patient>>(new Map());

  useEffect(() => {
    if (!debouncedSearch || debouncedSearch.length < 2) {
      setData([]);
      patientsRef.current.clear();
      return;
    }

    const searchPatients = async (): Promise<void> => {
      setLoading(true);
      try {
        // Search by name, identifier (MRN), or phone
        const results = await medplum.searchResources('Patient', {
          _filter: `name co "${debouncedSearch}" or identifier eq "${debouncedSearch}" or telecom eq "${debouncedSearch}"`,
          _count: '10',
          _sort: '-_lastUpdated',
        });

        patientsRef.current.clear();
        const labels: string[] = [];

        results.forEach((patient) => {
          const name = patient.name?.[0] ? formatHumanName(patient.name[0]) : 'Unknown';
          const mrn = patient.identifier?.find((id) => id.system?.includes('mrn'))?.value || patient.id;
          const phone = patient.telecom?.find((t) => t.system === 'phone')?.value || '';
          const gender = patient.gender ? patient.gender.charAt(0).toUpperCase() : '';
          const dob = patient.birthDate || '';

          const label = `${name} | MRN: ${mrn} | ${gender} | DOB: ${dob}${phone ? ` | ${phone}` : ''}`;
          labels.push(label);
          patientsRef.current.set(label, patient);
        });

        setData(labels);
      } catch (error) {
        console.error('Error searching patients:', error);
        setData([]);
      } finally {
        setLoading(false);
      }
    };

    searchPatients();
  }, [debouncedSearch, medplum]);

  const handleSelect = useCallback(
    (value: string) => {
      const patient = patientsRef.current.get(value);
      if (patient) {
        onSelect(patient);
        if (clearOnSelect) {
          setSearchValue('');
          setData([]);
        }
      }
    },
    [onSelect, clearOnSelect]
  );

  return (
    <Autocomplete
      label={label}
      placeholder={placeholder}
      value={searchValue}
      onChange={setSearchValue}
      onOptionSubmit={handleSelect}
      data={data}
      leftSection={loading ? <Loader size="xs" /> : <IconSearch size={16} />}
      disabled={disabled}
      filter={({ options }) => options} // Disable client-side filtering since we filter server-side
    />
  );
}
