// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { UserRole } from '../hooks/useUserRole';

export const DEV_ROLE_STORAGE_KEY = 'syntelyx-emr-dev-role';

export interface RoleDisplayInfo {
  label: string;
  short: string;
  color: string;
}

export const ROLE_DISPLAY_INFO: Record<UserRole, RoleDisplayInfo> = {
  administrator: { label: 'Administrator', short: 'ADM', color: 'gray' },
  doctor: { label: 'Doctor', short: 'DOC', color: 'blue' },
  nurse: { label: 'Nurse', short: 'NRS', color: 'teal' },
  receptionist: { label: 'Receptionist', short: 'RCP', color: 'orange' },
  lab_technician: { label: 'Lab Technician', short: 'LAB', color: 'cyan' },
  pharmacist: { label: 'Pharmacist', short: 'PHR', color: 'green' },
  radiologist: { label: 'Radiologist', short: 'RAD', color: 'indigo' },
  billing_officer: { label: 'Billing Officer', short: 'BIL', color: 'yellow' },
  unknown: { label: 'Unknown', short: '???', color: 'red' },
};

export function getStoredDevRole(): UserRole | null {
  if (import.meta.env.PROD) return null;
  const stored = localStorage.getItem(DEV_ROLE_STORAGE_KEY);
  if (stored && stored in ROLE_DISPLAY_INFO) {
    return stored as UserRole;
  }
  return null;
}

export function setStoredDevRole(role: UserRole | null): void {
  if (import.meta.env.PROD) return;
  if (role) {
    localStorage.setItem(DEV_ROLE_STORAGE_KEY, role);
  } else {
    localStorage.removeItem(DEV_ROLE_STORAGE_KEY);
  }
}
