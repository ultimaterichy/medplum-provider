// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Select, Stack, TextInput } from '@mantine/core';
import { useCallback, useMemo, useState } from 'react';
import type { JSX } from 'react';
import { getLGAsForState, getStateNames } from '../../data/nigeria-states';
import type { NigeriaAddress, NigeriaState } from '../../types/syntelyx-emr';

export interface NigeriaAddressFormProps {
  /** Current address value */
  readonly value?: Partial<NigeriaAddress>;
  /** Callback when address changes */
  readonly onChange: (address: NigeriaAddress) => void;
  /** Whether the form is disabled */
  readonly disabled?: boolean;
  /** Whether state and LGA are required */
  readonly required?: boolean;
}

export function NigeriaAddressForm(props: NigeriaAddressFormProps): JSX.Element {
  const { value, onChange, disabled, required } = props;

  const [selectedState, setSelectedState] = useState<string>(value?.state || '');

  const stateOptions = useMemo(() => getStateNames(), []);
  const lgaOptions = useMemo(() => getLGAsForState(selectedState), [selectedState]);

  const handleStateChange = useCallback(
    (newState: string | null) => {
      setSelectedState(newState || '');
      onChange({
        street: value?.street,
        city: value?.city,
        state: (newState as NigeriaState) || ('' as NigeriaState),
        lga: '', // Reset LGA when state changes
        country: 'Nigeria',
      });
    },
    [onChange, value?.street, value?.city]
  );

  const handleLgaChange = useCallback(
    (newLga: string | null) => {
      onChange({
        street: value?.street,
        city: value?.city,
        state: value?.state || ('' as NigeriaState),
        lga: newLga || '',
        country: 'Nigeria',
      });
    },
    [onChange, value?.street, value?.city, value?.state]
  );

  const handleFieldChange = useCallback(
    (field: 'street' | 'city', newValue: string) => {
      onChange({
        ...value,
        [field]: newValue,
        state: value?.state || ('' as NigeriaState),
        country: 'Nigeria',
      });
    },
    [onChange, value]
  );

  return (
    <Stack gap="sm">
      <TextInput
        label="Street Address"
        placeholder="Enter street address"
        value={value?.street || ''}
        onChange={(e) => handleFieldChange('street', e.target.value)}
        disabled={disabled}
      />

      <TextInput
        label="City / Town"
        placeholder="Enter city or town"
        value={value?.city || ''}
        onChange={(e) => handleFieldChange('city', e.target.value)}
        disabled={disabled}
      />

      <Select
        label="State"
        placeholder="Select state"
        data={stateOptions}
        value={selectedState}
        onChange={handleStateChange}
        disabled={disabled}
        required={required}
        searchable
        clearable
      />

      <Select
        label="Local Government Area (LGA)"
        placeholder={selectedState ? 'Select LGA' : 'Select state first'}
        data={lgaOptions}
        value={value?.lga || ''}
        onChange={handleLgaChange}
        disabled={disabled || !selectedState}
        required={required}
        searchable
        clearable
      />
    </Stack>
  );
}
