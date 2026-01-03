// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Text } from '@mantine/core';
import { SignInForm } from '@medplum/react';
import { IconHeartbeat } from '@tabler/icons-react';
import type { JSX } from 'react';
import { useNavigate } from 'react-router';
import classes from './SignInPage.module.css';

export function SignInPage(): JSX.Element {
  const navigate = useNavigate();

  return (
    <Box className={classes.wrapper}>
      <Box className={classes.card}>
        <Box className={classes.logo}>
          <IconHeartbeat size={32} color="white" stroke={1.5} />
        </Box>

        <Text className={classes.title}>Syntelyx EMR</Text>
        <Text className={classes.subtitle}>Sign in to your healthcare account</Text>

        <SignInForm
          projectId={import.meta.env.VITE_MEDPLUM_PROJECT_ID || undefined}
          googleClientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || undefined}
          onSuccess={() => navigate('/')?.catch(console.error)}
        />

        <Box className={classes.footer}>
          <Text size="xs" c="dimmed">
            © {new Date().getFullYear()} Syntelyx EMR. Secure Healthcare Platform.
          </Text>
        </Box>
      </Box>
    </Box>
  );
}
