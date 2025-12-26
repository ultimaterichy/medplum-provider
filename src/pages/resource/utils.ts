// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import type { ResourceType } from '@medplum/fhirtypes';

// Note: US Core profiles require NLM ValueSets which may not be available.
// Set VITE_USE_US_CORE_PROFILES=true to enable them (requires ValueSets to be loaded).
const useUSCoreProfiles = import.meta.env.VITE_USE_US_CORE_PROFILES === 'true';

export const RESOURCE_PROFILE_URLS: Partial<Record<ResourceType, string>> = useUSCoreProfiles
  ? {
      Patient: 'http://hl7.org/fhir/us/core/StructureDefinition/us-core-patient',
      ServiceRequest: 'http://medplum.com/StructureDefinition/medplum-provider-lab-procedure-servicerequest',
      Device: 'http://hl7.org/fhir/us/core/StructureDefinition/us-core-implantable-device',
    }
  : {};
