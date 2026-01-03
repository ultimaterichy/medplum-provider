// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
import { createReference, getReferenceString } from '@medplum/core';
import type { MedplumClient } from '@medplum/core';
import type { ChargeItem, CodeableConcept, Encounter, MedicationRequest, Patient, Practitioner, ServiceRequest } from '@medplum/fhirtypes';

export const CPT = 'http://www.ama-assn.org/go/cpt';

export interface CreateChargeItemParams {
  medplum: MedplumClient;
  patient: Patient;
  encounter?: Encounter;
  code: CodeableConcept;
  quantity?: number;
  unitPrice: number;
  performingOrganization?: string;
}

export async function createChargeItemFromOrder(params: CreateChargeItemParams): Promise<ChargeItem> {
  const { medplum, patient, encounter, code, quantity = 1, unitPrice } = params;
  const profile = medplum.getProfile();

  const chargeItem: ChargeItem = {
    resourceType: 'ChargeItem',
    status: 'billable',
    code,
    subject: createReference(patient),
    context: encounter ? createReference(encounter) : undefined,
    occurrenceDateTime: new Date().toISOString(),
    quantity: { value: quantity },
    priceOverride: {
      value: unitPrice * quantity,
      currency: 'NGN',
    },
    enterer: profile ? createReference(profile as Practitioner) : undefined,
  };

  return medplum.createResource(chargeItem);
}

export async function createChargeItemsFromMedicationRequest(
  medplum: MedplumClient,
  patient: Patient,
  encounter: Encounter | undefined,
  medicationRequest: MedicationRequest,
  unitPrice: number
): Promise<ChargeItem> {
  const profile = medplum.getProfile();
  const quantity = medicationRequest.dispenseRequest?.quantity?.value || 1;
  const code: CodeableConcept = medicationRequest.medicationCodeableConcept || {
    text: medicationRequest.medicationReference?.display || 'Medication',
  };

  const chargeItem: ChargeItem = {
    resourceType: 'ChargeItem',
    status: 'billable',
    code,
    subject: createReference(patient),
    context: encounter ? createReference(encounter) : undefined,
    occurrenceDateTime: new Date().toISOString(),
    quantity: { value: quantity },
    priceOverride: {
      value: unitPrice * quantity,
      currency: 'NGN',
    },
    enterer: profile ? createReference(profile as Practitioner) : undefined,
    supportingInformation: [{ reference: getReferenceString(medicationRequest) }],
  };

  return medplum.createResource(chargeItem);
}

export async function createChargeItemFromServiceRequest(
  medplum: MedplumClient,
  patient: Patient,
  encounter: Encounter | undefined,
  serviceRequest: ServiceRequest,
  unitPrice: number
): Promise<ChargeItem> {
  const profile = medplum.getProfile();
  const code: CodeableConcept = serviceRequest.code || { text: 'Service' };

  const chargeItem: ChargeItem = {
    resourceType: 'ChargeItem',
    status: 'billable',
    code,
    subject: createReference(patient),
    context: encounter ? createReference(encounter) : undefined,
    occurrenceDateTime: new Date().toISOString(),
    quantity: { value: 1 },
    priceOverride: {
      value: unitPrice,
      currency: 'NGN',
    },
    enterer: profile ? createReference(profile as Practitioner) : undefined,
    supportingInformation: [{ reference: getReferenceString(serviceRequest) }],
  };

  return medplum.createResource(chargeItem);
}

/**
 * Standalone function to fetch and apply ChargeItemDefinition to charge item
 * @param medplum - Medplum client instance
 * @param chargeItem - Current charge item
 * @returns Promise with updated charge items
 */
export async function applyChargeItemDefinition(medplum: MedplumClient, chargeItem: ChargeItem): Promise<ChargeItem> {
  if (!chargeItem.definitionCanonical || chargeItem.definitionCanonical.length === 0) {
    return chargeItem;
  }

  const searchResult = await medplum.searchResources(
    'ChargeItemDefinition',
    `url=${chargeItem.definitionCanonical[0]}`
  );

  if (searchResult.length === 0) {
    return chargeItem;
  }

  const chargeItemDefinition = searchResult[0];
  const applyResult = await medplum.post(
    medplum.fhirUrl('ChargeItemDefinition', chargeItemDefinition.id as string, '$apply'),
    {
      resourceType: 'Parameters',
      parameter: [
        {
          name: 'chargeItem',
          valueReference: {
            reference: getReferenceString(chargeItem),
          },
        },
      ],
    }
  );

  return applyResult as ChargeItem;
}

export async function getChargeItemsForEncounter(medplum: MedplumClient, encounter: Encounter): Promise<ChargeItem[]> {
  if (!encounter) {
    return [];
  }

  const chargeItems = await medplum.searchResources('ChargeItem', `context=${getReferenceString(encounter)}`);
  const updatedChargeItems = await Promise.all(
    chargeItems.map((chargeItem) => applyChargeItemDefinition(medplum, chargeItem))
  );
  return updatedChargeItems;
}

export function calculateTotalPrice(items: ChargeItem[]): number {
  return items.reduce((sum, item) => sum + (item.priceOverride?.value || 0), 0);
}
