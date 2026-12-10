import { store } from './store';
import { StudyLevel } from '../types';
import { computeCheckinWindowStatus } from '../utils/scheduleTiming';

export async function finalizeClosedAttendanceSessions(): Promise<number> {
  const levels: StudyLevel[] = [100, 200, 300, 400];
  const settingsToCheck: Array<NonNullable<Awaited<ReturnType<typeof store.getCheckinSettings>>>> = [];

  const safeAdd = (value: Awaited<ReturnType<typeof store.getCheckinSettings>>) => {
    if (value) settingsToCheck.push(value);
  };

  try {
    safeAdd(await store.getCheckinSettings());
  } catch (error) {
    console.warn('Skipping invalid global check-in settings during finalization:', error);
  }

  for (const level of levels) {
    for (let weekNumber = 1; weekNumber <= 6; weekNumber++) {
      try {
        safeAdd(await store.getCheckinSettings(level, weekNumber));
      } catch (error) {
        console.warn(`Skipping invalid check-in settings for level ${level}, week ${weekNumber}:`, error);
      }
    }
  }

  let markedCount = 0;
  for (const settings of settingsToCheck) {
    try {
      if (!settings.enabled || computeCheckinWindowStatus(settings).state !== 'CLOSED') continue;
      markedCount += await store.autoMarkAbsentForEligibleStudents(settings);
    } catch (error) {
      console.warn('Skipping finalization for a broken check-in schedule:', settings, error);
    }
  }

  return markedCount;
}