// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Button, Card, Group, Stack, Tabs, Text, Title } from '@mantine/core';
import { IconCalendarPlus, IconClipboardCheck, IconListNumbers, IconUserPlus } from '@tabler/icons-react';
import { useCallback } from 'react';
import type { JSX } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { AppointmentBooking } from '../../components/reception/AppointmentBooking';
import { PatientCheckIn } from '../../components/reception/PatientCheckIn';
import { QueueDisplay } from '../../components/reception/QueueDisplay';

type ReceptionTab = 'register' | 'booking' | 'checkin' | 'queue';

export function ReceptionPage(): JSX.Element {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as ReceptionTab) || 'checkin';

  const handleTabChange = useCallback(
    (value: string | null) => {
      if (value) {
        if (value === 'register') {
          // Redirect to the main patient registration form
          navigate('/Patient/new');
          return;
        }
        setSearchParams({ tab: value });
      }
    },
    [navigate, setSearchParams]
  );

  const handleBookingSuccess = useCallback(() => {
    // Stay on booking or switch to queue
    setSearchParams({ tab: 'queue' });
  }, [setSearchParams]);

  return (
    <Box p="md" style={{ minHeight: '100%' }}>
      <Title order={2} mb="lg">
        Reception
      </Title>

      <Tabs value={activeTab} onChange={handleTabChange}>
        <Tabs.List mb="md">
          <Tabs.Tab value="register" leftSection={<IconUserPlus size={16} />}>
            New Patient
          </Tabs.Tab>
          <Tabs.Tab value="checkin" leftSection={<IconClipboardCheck size={16} />}>
            Patient Check-In
          </Tabs.Tab>
          <Tabs.Tab value="booking" leftSection={<IconCalendarPlus size={16} />}>
            Appointment Booking
          </Tabs.Tab>
          <Tabs.Tab value="queue" leftSection={<IconListNumbers size={16} />}>
            Queue Display
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="register">
          <Card withBorder padding="lg">
            <Stack gap="md">
              <Title order={4}>Register New Patient</Title>
              <Text c="dimmed">
                Click the button below to open the patient registration form. After registration, return here for
                check-in and appointment booking.
              </Text>
              <Group>
                <Button leftSection={<IconUserPlus size={16} />} onClick={() => navigate('/Patient/new')}>
                  Open Registration Form
                </Button>
              </Group>
            </Stack>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="checkin">
          <PatientCheckIn />
        </Tabs.Panel>

        <Tabs.Panel value="booking">
          <AppointmentBooking onSuccess={handleBookingSuccess} />
        </Tabs.Panel>

        <Tabs.Panel value="queue">
          <QueueDisplay title="Patient Queue" />
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}
