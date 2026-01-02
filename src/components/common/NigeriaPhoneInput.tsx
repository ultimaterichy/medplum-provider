// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Group, Text, TextInput } from '@mantine/core';
import { IconPhone } from '@tabler/icons-react';
import { useCallback, useState } from 'react';
import type { JSX } from 'react';

export interface NigeriaPhoneInputProps {
  /** The phone number value (without country code) */
  readonly value?: string;
  /** Callback when phone number changes */
  readonly onChange?: (value: string) => void;
  /** Callback when full international number changes (with +234) */
  readonly onChangeInternational?: (value: string) => void;
  /** Input label */
  readonly label?: string;
  /** Placeholder text */
  readonly placeholder?: string;
  /** Whether the field is required */
  readonly required?: boolean;
  /** Whether the field is disabled */
  readonly disabled?: boolean;
  /** Error message */
  readonly error?: string;
  /** Description text */
  readonly description?: string;
}

/**
 * Nigerian phone number input with +234 country code prefix.
 * Formats and validates Nigerian mobile and landline numbers.
 * 
 * Nigerian phone number formats:
 * - Mobile: 0801, 0802, 0803, 0805, 0806, 0807, 0808, 0809, 0810, 0811, 0812, 0813, 0814, 0815, 0816, 0817, 0818, 0819, 0909, 0908, 0907, 0906, 0905, 0904, 0903, 0902, 0901, 0915, 0916
 * - When stored internationally: +234XXXXXXXXXX (11 digits after +234)
 */
export function NigeriaPhoneInput(props: NigeriaPhoneInputProps): JSX.Element {
  const {
    value = '',
    onChange,
    onChangeInternational,
    label = 'Phone Number',
    placeholder = '0801 234 5678',
    required = false,
    disabled = false,
    error,
    description,
  } = props;

  const [localValue, setLocalValue] = useState(value);

  // Format phone number as user types
  const formatPhoneNumber = useCallback((input: string): string => {
    // Remove all non-digit characters
    const digits = input.replace(/\D/g, '');
    
    // Limit to 11 digits (Nigerian mobile format)
    const limited = digits.slice(0, 11);
    
    // Format as 0XXX XXX XXXX
    if (limited.length <= 4) {
      return limited;
    } else if (limited.length <= 7) {
      return `${limited.slice(0, 4)} ${limited.slice(4)}`;
    } else {
      return `${limited.slice(0, 4)} ${limited.slice(4, 7)} ${limited.slice(7)}`;
    }
  }, []);

  // Convert to international format
  const toInternational = useCallback((input: string): string => {
    const digits = input.replace(/\D/g, '');
    if (digits.length === 0) return '';
    
    // If starts with 0, replace with +234
    if (digits.startsWith('0')) {
      return `+234${digits.slice(1)}`;
    }
    // If already starts with 234, add +
    if (digits.startsWith('234')) {
      return `+${digits}`;
    }
    // Otherwise assume local number, add +234
    return `+234${digits}`;
  }, []);

  // Validate Nigerian phone number
  const validateNumber = useCallback((input: string): boolean => {
    const digits = input.replace(/\D/g, '');
    
    // Must be 11 digits for Nigerian mobile
    if (digits.length !== 11) return false;
    
    // Must start with 0
    if (!digits.startsWith('0')) return false;
    
    // Valid Nigerian mobile prefixes
    const validPrefixes = [
      '0701', '0702', '0703', '0704', '0705', '0706', '0707', '0708', '0709',
      '0801', '0802', '0803', '0804', '0805', '0806', '0807', '0808', '0809',
      '0810', '0811', '0812', '0813', '0814', '0815', '0816', '0817', '0818', '0819',
      '0901', '0902', '0903', '0904', '0905', '0906', '0907', '0908', '0909',
      '0912', '0913', '0915', '0916',
    ];
    
    const prefix = digits.slice(0, 4);
    return validPrefixes.includes(prefix);
  }, []);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const formatted = formatPhoneNumber(rawValue);
    const digits = rawValue.replace(/\D/g, '');
    
    setLocalValue(formatted);
    onChange?.(digits);
    
    // Only emit international format when we have a complete number
    if (digits.length === 11) {
      onChangeInternational?.(toInternational(digits));
    }
  }, [formatPhoneNumber, toInternational, onChange, onChangeInternational]);

  // Compute validation error
  const digits = localValue.replace(/\D/g, '');
  const validationError = digits.length > 0 && digits.length === 11 && !validateNumber(localValue)
    ? 'Invalid Nigerian phone number'
    : undefined;

  return (
    <TextInput
      label={label}
      placeholder={placeholder}
      required={required}
      disabled={disabled}
      description={description}
      error={error || validationError}
      value={localValue}
      onChange={handleChange}
      leftSection={
        <Group gap={4} wrap="nowrap">
          <IconPhone size={16} />
          <Text size="sm" c="dimmed">+234</Text>
        </Group>
      }
      leftSectionWidth={75}
      maxLength={15} // Formatted length with spaces
    />
  );
}

/**
 * Parse an international phone number to local Nigerian format
 */
export function parseNigerianPhone(international: string): string {
  if (!international) return '';
  
  // Remove all non-digit characters except leading +
  let digits = international.replace(/[^\d+]/g, '');
  
  // Handle +234 prefix
  if (digits.startsWith('+234')) {
    return '0' + digits.slice(4);
  }
  // Handle 234 prefix without +
  if (digits.startsWith('234') && digits.length > 10) {
    return '0' + digits.slice(3);
  }
  
  return digits;
}

/**
 * Format a phone number for display
 */
export function formatNigerianPhone(phone: string): string {
  const local = parseNigerianPhone(phone);
  const digits = local.replace(/\D/g, '');
  
  if (digits.length !== 11) return phone;
  
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}
