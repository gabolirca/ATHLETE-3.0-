import { localDateOfDevice } from '@/lib/localDate';

let startDate: string | null = null;

export function setHistoryStartDate(value: string | null) { startDate = value; }
export function getHistoryStartDate() { return startDate; }
export function isVisibleHistoryDate(value: string) { return !startDate || localDateOfDevice(new Date(value)) >= startDate; }
