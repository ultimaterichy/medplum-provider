// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0
export const SAVE_TIMEOUT_MS = 1500;

export const DICOM_CONFIG = {
  OHIF_VIEWER_URL: import.meta.env.VITE_OHIF_VIEWER_URL || 'https://viewer.ohif.org',
  DICOMWEB_URL: import.meta.env.VITE_DICOMWEB_URL || '',
  DICOMWEB_PREFIX: import.meta.env.VITE_DICOMWEB_PREFIX || '/dicom-web',
  USE_EMBEDDED_VIEWER: import.meta.env.VITE_USE_EMBEDDED_VIEWER === 'true',
} as const;

export const VIEWING_PRESETS = {
  CT_SOFT_TISSUE: { windowCenter: 40, windowWidth: 400 },
  CT_LUNG: { windowCenter: -600, windowWidth: 1500 },
  CT_BONE: { windowCenter: 300, windowWidth: 1500 },
  CT_BRAIN: { windowCenter: 40, windowWidth: 80 },
  CT_LIVER: { windowCenter: 60, windowWidth: 150 },
  XRAY_DEFAULT: { windowCenter: 2048, windowWidth: 4096 },
} as const;

export type ViewingPreset = keyof typeof VIEWING_PRESETS;
