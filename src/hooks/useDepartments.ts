// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { Organization } from '@medplum/fhirtypes';
import { useMedplum } from '@medplum/react';
import { useCallback, useEffect, useState } from 'react';

export interface DepartmentOption {
  value: string;
  label: string;
  organization: Organization;
}

export interface UseDepartmentsResult {
  departments: DepartmentOption[];
  organizations: Organization[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

const DEPT_TYPE_CODINGS = [
  { system: 'http://terminology.hl7.org/CodeSystem/organization-type', code: 'dept' },
  { system: 'https://syntelyx-emr.com/organization-type', code: 'department' },
];

function isDepartmentOrganization(org: Organization): boolean {
  const typeCodings = org.type?.flatMap((t) => t.coding || []) || [];
  return typeCodings.some((coding) =>
    DEPT_TYPE_CODINGS.some((deptType) => coding.system === deptType.system && coding.code === deptType.code)
  );
}

export function useDepartments(activeOnly = true): UseDepartmentsResult {
  const medplum = useMedplum();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const results = await medplum.searchResources('Organization', {
        _count: '200',
        _sort: 'name',
      });

      const deptOrgs = results.filter((org) => {
        if (activeOnly && org.active === false) {
          return false;
        }
        return isDepartmentOrganization(org);
      });

      setOrganizations(deptOrgs);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load departments'));
    } finally {
      setLoading(false);
    }
  }, [medplum, activeOnly]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const departments: DepartmentOption[] = organizations.map((org) => ({
    value: org.id || '',
    label: org.name || org.alias?.[0] || org.id || 'Unknown Department',
    organization: org,
  }));

  return {
    departments,
    organizations,
    loading,
    error,
    refresh: loadDepartments,
  };
}
