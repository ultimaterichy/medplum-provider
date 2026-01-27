// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

export { AlertDialog, ConfirmationDialog, confirmDelete, useConfirmation } from './ConfirmationDialog';
export type {
  AlertDialogProps,
  ConfirmationDialogProps,
  ConfirmationType,
  UseConfirmationOptions,
  UseConfirmationReturn,
} from './ConfirmationDialog';

export { ErrorBoundary, withErrorBoundary } from './ErrorBoundary';
export type { ErrorBoundaryProps } from './ErrorBoundary';

export { InlineLoader, LoadingOverlay, LoadingSpinner } from './LoadingSpinner';
export type { InlineLoaderProps, LoadingOverlayProps, LoadingSpinnerProps } from './LoadingSpinner';

export { NigeriaAddressForm } from './NigeriaAddressForm';
export type { NigeriaAddressFormProps } from './NigeriaAddressForm';

export {
  formatNigerianPhone,
  NigeriaPhoneInput,
  parseNigerianPhone,
} from './NigeriaPhoneInput';
export type { NigeriaPhoneInputProps } from './NigeriaPhoneInput';

export { PatientBanner } from './PatientBanner';
export type { PatientBannerProps } from './PatientBanner';

export { PatientSearch } from './PatientSearch';
export type { PatientSearchProps } from './PatientSearch';

export { PaymentStatusBadge } from './PaymentStatusBadge';
export type { PaymentStatusBadgeProps } from './PaymentStatusBadge';

export { PriorityIndicator } from './PriorityIndicator';
export type { PriorityIndicatorProps } from './PriorityIndicator';

export { QueueStatusBadge } from './QueueStatusBadge';
export type { QueueStatusBadgeProps } from './QueueStatusBadge';

export { DataTable } from './DataTable';
export type { DataTableColumn, DataTableProps } from './DataTable';

export { RoleGuard } from './RoleGuard';
