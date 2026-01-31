// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { useMedplum, useMedplumProfile } from '@medplum/react';
import type { Practitioner, PractitionerRole } from '@medplum/fhirtypes';
import { useCallback, useEffect, useState } from 'react';
import { getReferenceString } from '@medplum/core';
import { getStoredDevRole, setStoredDevRole } from '../config/dev-roles';

export type UserRole =
  | 'administrator'
  | 'doctor'
  | 'nurse'
  | 'receptionist'
  | 'lab_technician'
  | 'pharmacist'
  | 'radiologist'
  | 'billing_officer'
  | 'unknown';

const ROLE_CODE_MAP: Record<string, UserRole> = {
  administrator: 'administrator',
  admin: 'administrator',
  doctor: 'doctor',
  physician: 'doctor',
  nurse: 'nurse',
  receptionist: 'receptionist',
  'front-desk': 'receptionist',
  lab_technician: 'lab_technician',
  'lab-technician': 'lab_technician',
  laboratory: 'lab_technician',
  pharmacist: 'pharmacist',
  pharmacy: 'pharmacist',
  radiologist: 'radiologist',
  radiology: 'radiologist',
  billing_officer: 'billing_officer',
  'billing-officer': 'billing_officer',
  billing: 'billing_officer',
};

const ROLE_ROUTE_ACCESS: Record<UserRole, string[]> = {
  administrator: ['*'],
  doctor: [
    '/dashboard',
    '/Patient',
    '/Encounter',
    '/schedule',
    '/Communication',
    '/Task',
    '/Spaces',
    '/inpatient',
    '/emergency',
  ],
  nurse: ['/dashboard', '/Patient', '/Encounter', '/inpatient', '/emergency', '/Task', '/Communication'],
  receptionist: ['/reception', '/Patient', '/schedule', '/Communication'],
  lab_technician: ['/laboratory', '/Patient', '/Task'],
  pharmacist: ['/pharmacy', '/Patient', '/Task'],
  radiologist: ['/radiology', '/Patient', '/Task'],
  billing_officer: ['/billing', '/Patient', '/Task'],
  unknown: ['/Patient', '/Communication'],
};

interface UseUserRoleResult {
  role: UserRole;
  roles: UserRole[];
  practitionerRoles: PractitionerRole[];
  loading: boolean;
  hasAccess: (route: string) => boolean;
  isAdmin: boolean;
  isClinical: boolean;
  isDevOverride: boolean;
  setDevRole: (role: UserRole | null) => void;
}

export function useUserRole(): UseUserRoleResult {
  const medplum = useMedplum();
  const profile = useMedplumProfile() as Practitioner | undefined;
  const [practitionerRoles, setPractitionerRoles] = useState<PractitionerRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [devOverrideRole, setDevOverrideRole] = useState<UserRole | null>(() => getStoredDevRole());

  useEffect(() => {
    if (!profile?.id) {
      setLoading(false);
      return;
    }

    const loadRoles = async (): Promise<void> => {
      try {
        const roles = await medplum.searchResources('PractitionerRole', {
          practitioner: getReferenceString(profile),
          active: 'true',
        });
        setPractitionerRoles(roles);
      } catch {
        setPractitionerRoles([]);
      } finally {
        setLoading(false);
      }
    };

    loadRoles();
  }, [medplum, profile]);

  const setDevRole = useCallback((role: UserRole | null) => {
    setStoredDevRole(role);
    setDevOverrideRole(role);
  }, []);

  const isDevOverride = !import.meta.env.PROD && devOverrideRole !== null;

  const realRoles: UserRole[] = practitionerRoles
    .flatMap((pr) => pr.code?.flatMap((c) => c.coding?.map((coding) => coding.code)) || [])
    .filter((code): code is string => !!code)
    .map((code) => ROLE_CODE_MAP[code.toLowerCase()] || 'unknown')
    .filter((role, index, arr) => arr.indexOf(role) === index);

  const roles: UserRole[] = isDevOverride ? [devOverrideRole] : realRoles;

  const primaryRole: UserRole = isDevOverride
    ? devOverrideRole
    : roles.includes('administrator')
      ? 'administrator'
      : roles.includes('doctor')
        ? 'doctor'
        : roles[0] || 'unknown';

  const hasAccess = useCallback(
    (route: string): boolean => {
      if (roles.includes('administrator')) return true;

      const normalizedRoute = route.split('?')[0].split('/').slice(0, 2).join('/') || '/';

      return roles.some((role) => {
        const allowedRoutes = ROLE_ROUTE_ACCESS[role] || [];
        return allowedRoutes.some((allowed) => {
          if (allowed === '*') return true;
          if (allowed === normalizedRoute) return true;
          if (normalizedRoute.startsWith(allowed)) return true;
          return false;
        });
      });
    },
    [roles]
  );

  const isAdmin = roles.includes('administrator');
  const isClinical = roles.some((r) => ['doctor', 'nurse'].includes(r));

  return {
    role: primaryRole,
    roles,
    practitionerRoles,
    loading,
    hasAccess,
    isAdmin,
    isClinical,
    isDevOverride,
    setDevRole,
  };
}
