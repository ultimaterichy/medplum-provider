// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import type { BotEvent, MedplumClient } from '@medplum/core';
import type { Invoice, Patient, PaymentReconciliation } from '@medplum/fhirtypes';

interface CredoPaymentRequest {
  readonly amount: number;
  readonly email: string;
  readonly reference?: string;
  readonly currency?: 'NGN' | 'USD';
  readonly callbackUrl?: string;
  readonly customerFirstName?: string;
  readonly customerLastName?: string;
  readonly customerPhoneNumber?: string;
  readonly metadata?: Record<string, unknown>;
}

interface CredoPaymentResponse {
  readonly status: number;
  readonly message: string;
  readonly data: {
    readonly authorizationUrl: string;
    readonly reference: string;
    readonly credoReference: string;
  };
}

interface CredoWebhookPayload {
  readonly event: string;
  readonly data: {
    readonly businessCode: string;
    readonly transRef: string;
    readonly businessRef: string;
    readonly debitedAmount: number;
    readonly transAmount: number;
    readonly transFeeAmount: number;
    readonly settlementAmount: number;
    readonly customerId: string;
    readonly transactionDate: string;
    readonly currencyCode: string;
    readonly status: number;
    readonly customer: {
      readonly customerEmail: string;
      readonly firstName: string;
      readonly lastName: string;
      readonly phoneNo: string;
    };
  };
}

interface GeneratePaymentLinkInput {
  readonly action: 'generate-payment-link';
  readonly invoiceId: string;
  readonly callbackUrl?: string;
}

interface PaymentWebhookInput {
  readonly action: 'payment-webhook';
  readonly payload: CredoWebhookPayload;
  readonly signature: string;
}

type BotInput = GeneratePaymentLinkInput | PaymentWebhookInput;

const CREDO_API_URL = 'https://api.credocentral.com';

export async function handler(medplum: MedplumClient, event: BotEvent<BotInput>): Promise<unknown> {
  const input = event.input;

  if (input.action === 'generate-payment-link') {
    return generatePaymentLink(medplum, event, input);
  } else if (input.action === 'payment-webhook') {
    return handlePaymentWebhook(medplum, event, input);
  }

  throw new Error(`Unknown action: ${(input as { action: string }).action}`);
}

async function generatePaymentLink(
  medplum: MedplumClient,
  event: BotEvent<BotInput>,
  input: GeneratePaymentLinkInput
): Promise<{ paymentUrl: string; reference: string }> {
  const publicKey = event.secrets['CREDO_PUBLIC_KEY']?.valueString;
  if (!publicKey) {
    throw new Error('Missing CREDO_PUBLIC_KEY in bot secrets');
  }

  const invoice = await medplum.readResource('Invoice', input.invoiceId);
  if (!invoice) {
    throw new Error(`Invoice ${input.invoiceId} not found`);
  }

  if (invoice.status === 'balanced') {
    throw new Error(`Invoice ${input.invoiceId} is already paid`);
  }

  const patientRef = invoice.subject;
  if (!patientRef?.reference?.startsWith('Patient/')) {
    throw new Error(`Invoice ${input.invoiceId} has no patient reference`);
  }

  const patient = (await medplum.readReference(patientRef as { reference: string })) as Patient;

  const totalAmount = invoice.totalNet?.value || invoice.totalGross?.value || 0;
  const amountInKobo = Math.round(totalAmount * 100);

  const email = patient.telecom?.find((t) => t.system === 'email')?.value;
  if (!email) {
    throw new Error(`Patient ${patient.id} has no email address`);
  }

  const paymentRequest: CredoPaymentRequest = {
    amount: amountInKobo,
    email,
    reference: `INV-${invoice.id}-${Date.now()}`,
    currency: 'NGN',
    callbackUrl: input.callbackUrl,
    customerFirstName: patient.name?.[0]?.given?.[0],
    customerLastName: patient.name?.[0]?.family,
    customerPhoneNumber: patient.telecom?.find((t) => t.system === 'phone')?.value,
    metadata: {
      invoiceId: invoice.id,
      patientId: patient.id,
    },
  };

  const response = await fetch(`${CREDO_API_URL}/transaction/initialize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: publicKey,
    },
    body: JSON.stringify(paymentRequest),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Credo API error: ${response.status} - ${errorText}`);
  }

  const result = (await response.json()) as CredoPaymentResponse;

  console.log(`Payment link generated for invoice ${invoice.id}: ${result.data.authorizationUrl}`);

  return {
    paymentUrl: result.data.authorizationUrl,
    reference: result.data.reference,
  };
}

async function handlePaymentWebhook(
  medplum: MedplumClient,
  _event: BotEvent<BotInput>,
  input: PaymentWebhookInput
): Promise<PaymentReconciliation | { error: string }> {
  const { payload } = input;

  if (payload.event !== 'transaction.successful') {
    console.log(`Ignoring webhook event: ${payload.event}`);
    return { error: `Unhandled event type: ${payload.event}` };
  }

  if (payload.data.status !== 0) {
    console.log(`Transaction not successful, status: ${payload.data.status}`);
    return { error: 'Transaction not successful' };
  }

  const reference = payload.data.businessRef;
  const invoiceIdMatch = reference.match(/^INV-([^-]+)-/);
  if (!invoiceIdMatch) {
    console.log(`Could not extract invoice ID from reference: ${reference}`);
    return { error: 'Invalid reference format' };
  }

  const invoiceId = invoiceIdMatch[1];

  let invoice: Invoice;
  try {
    invoice = await medplum.readResource('Invoice', invoiceId);
  } catch {
    console.log(`Invoice ${invoiceId} not found`);
    return { error: `Invoice ${invoiceId} not found` };
  }

  const amountPaid = payload.data.transAmount / 100;

  const paymentReconciliation = await medplum.createResource<PaymentReconciliation>({
    resourceType: 'PaymentReconciliation',
    status: 'active',
    created: new Date().toISOString(),
    paymentDate: payload.data.transactionDate,
    paymentAmount: {
      value: amountPaid,
      currency: payload.data.currencyCode as 'NGN' | 'USD',
    },
    paymentIdentifier: {
      system: 'https://credocentral.com/transaction',
      value: payload.data.transRef,
    },
    detail: [
      {
        type: {
          coding: [
            {
              system: 'http://terminology.hl7.org/CodeSystem/payment-type',
              code: 'payment',
              display: 'Payment',
            },
          ],
        },
        request: {
          reference: `Invoice/${invoiceId}`,
        },
        amount: {
          value: amountPaid,
          currency: payload.data.currencyCode as 'NGN' | 'USD',
        },
        date: payload.data.transactionDate,
      },
    ],
  });

  const invoiceTotal = invoice.totalNet?.value || invoice.totalGross?.value || 0;
  const newStatus: Invoice['status'] = amountPaid >= invoiceTotal ? 'balanced' : 'issued';

  await medplum.updateResource({
    ...invoice,
    status: newStatus,
  });

  console.log(`Payment recorded for invoice ${invoiceId}: ${amountPaid} ${payload.data.currencyCode}`);

  return paymentReconciliation;
}
