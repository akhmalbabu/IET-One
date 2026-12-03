// Single Source of Truth for College 6-Period Timetable Schedule
const COLLEGE_PERIODS = [
  { period: 1, label: '1st Hour', shortLabel: '1st Hr', timeRange: '09:30 AM – 10:30 AM', compactTime: '09:30–10:30', startMin: 570, endMin: 630 },
  { period: 2, label: '2nd Hour', shortLabel: '2nd Hr', timeRange: '10:30 AM – 11:30 AM', compactTime: '10:30–11:30', startMin: 630, endMin: 690 },
  { period: 3, label: '3rd Hour', shortLabel: '3rd Hr', timeRange: '11:30 AM – 12:30 PM', compactTime: '11:30–12:30', startMin: 690, endMin: 750 },
  { period: 4, label: '4th Hour', shortLabel: '4th Hr', timeRange: '01:30 PM – 02:30 PM', compactTime: '01:30–02:30', startMin: 810, endMin: 870 },
  { period: 5, label: '5th Hour', shortLabel: '5th Hr', timeRange: '02:30 PM – 03:30 PM', compactTime: '02:30–03:30', startMin: 870, endMin: 930 },
  { period: 6, label: '6th Hour', shortLabel: '6th Hr', timeRange: '03:30 PM – 04:30 PM', compactTime: '03:30–04:30', startMin: 930, endMin: 990 }
];

function getPeriodRangeLabel(startPeriod, endPeriod) {
  const start = Number(startPeriod) || 1;
  const end = (Number(endPeriod) && Number(endPeriod) >= start && Number(endPeriod) <= 6) ? Number(endPeriod) : start;
  if (start < 1 || start > 6) return '';
  const startP = COLLEGE_PERIODS[start - 1];
  const endP = COLLEGE_PERIODS[end - 1];
  const hours = end - start + 1;
  const hrSuffix = hours === 1 ? '1 hr' : `${hours} hrs`;
  const startTime = startP.timeRange.split('–')[0].trim();
  const endTime = endP.timeRange.split('–')[1].trim();

  if (hours === 1) {
    return `(${startP.label} · ${startP.timeRange} · ${hrSuffix})`;
  }
  return `(${startP.label} to ${endP.label} · ${startTime} – ${endTime} · ${hrSuffix})`;
}

module.exports = {
  COLLEGE_PERIODS,
  getPeriodRangeLabel
};
