// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

import { Box, Tabs, Title } from '@mantine/core';
import { IconCalendarPlus, IconClipboardCheck, IconHeartbeat, IconListNumbers } from '@tabler/icons-react';
import { useCallback } from 'react';
import type { JSX } from 'react';
import { useSearchParams } from 'react-router';
import { AppointmentBooking } from '../../components/reception/AppointmentBooking';
import { PatientCheckIn } from '../../components/reception/PatientCheckIn';
import { QueueDisplay } from '../../components/reception/QueueDisplay';
import { VitalsStation } from '../../components/reception/VitalsStation';

type ReceptionTab = 'booking' | 'checkin' | 'vitals' | 'queue';

export function ReceptionPage(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as ReceptionTab) || 'booking';

  const handleTabChange = useCallback(
    (value: string | null) => {
      if (value) {
        setSearchParams({ tab: value });
      }
    },
    [setSearchParams]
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
          <Tabs.Tab value="booking" leftSection={<IconCalendarPlus size={16} />}>
            Appointment Booking
          </Tabs.Tab>
          <Tabs.Tab value="checkin" leftSection={<IconClipboardCheck size={16} />}>
            Patient Check-In
          </Tabs.Tab>
          <Tabs.Tab value="vitals" leftSection={<IconHeartbeat size={16} />}>
            Vitals Station
          </Tabs.Tab>
          <Tabs.Tab value="queue" leftSection={<IconListNumbers size={16} />}>
            Queue Display
          </Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="booking">
          <AppointmentBooking onSuccess={handleBookingSuccess} />
        </Tabs.Panel>

        <Tabs.Panel value="checkin">
          <PatientCheckIn />
        </Tabs.Panel>

        <Tabs.Panel value="vitals">
          <VitalsStation />
        </Tabs.Panel>

        <Tabs.Panel value="queue">
          <QueueDisplay title="Patient Queue" />
        </Tabs.Panel>
      </Tabs>
    </Box>
  );
}
