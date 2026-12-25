import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVietnameseDate,
  calculateBacklogAgeDays,
  getBacklogAgeBucket,
  computeDashboardKPIs,
  detectAnomalies,
  parseMarkdownReport,
  mapProgressToStatus,
} from './operationsLogic.ts';
import type { WorkOrder } from '../types/operations.ts';

function makeWO(overrides: Partial<WorkOrder>): WorkOrder {
  return {
    id: 'WO-TEST-1',
    content: 'Kiểm tra thiết bị',
    basis: 'Định kỳ',
    workType: 'Kế hoạch',
    systemGroup: 'other',
    subsystem: 'Hệ thống khác',
    equipmentCode: 'Chung',
    location: 'Ga QT',
    recordedDate: '01/10/2026',
    priority: 'Trung bình',
    assignedTeam: 'Đội VH Điện QT',
    assignee: 'Ca trực',
    status: 'Đang xử lý',
    rootCause: 'Chưa xác định',
    resolution: '',
    result: '',
    notes: '',
    isCarryover: false,
    carryoverCount: 0,
    needsConfirmation: false,
    updatedBy: 'test',
    updatedAt: new Date().toISOString(),
    sourceFile: 'test.md',
    sourceReports: ['test.md'],
    rawText: 'raw',
    updates: [],
    ...overrides,
  };
}

test('parseVietnameseDate handles valid, range, and impossible calendar dates', () => {
  const valid = parseVietnameseDate('6/9/2026');
  assert.equal(valid.isValid, true);
  assert.equal(valid.normalized, '06/09/2026');

  const range = parseVietnameseDate('02-08/03/2026');
  assert.equal(range.isValid, true);
  assert.equal(range.normalized, '02/03/2026');

  // Real anomaly from source files: 31/04/2026 does not exist
  const invalidApril = parseVietnameseDate('31/04/2026');
  assert.equal(invalidApril.isValid, false);
  assert.ok(invalidApril.warning);

  const empty = parseVietnameseDate('');
  assert.equal(empty.isValid, false);
});

test('calculateBacklogAgeDays and getBacklogAgeBucket classify correctly', () => {
  const ref = new Date('2026-11-10T00:00:00Z');
  assert.equal(calculateBacklogAgeDays('05/11/2026', ref), 5);
  assert.equal(getBacklogAgeBucket(5), '0-7');
  assert.equal(getBacklogAgeBucket(20), '8-30');
  assert.equal(getBacklogAgeBucket(60), '31-90');
  assert.equal(getBacklogAgeBucket(120), '>90');
  assert.equal(getBacklogAgeBucket(null), 'unknown');
});

test('mapProgressToStatus never treats Tiếp tục theo dõi as Đã xong', () => {
  assert.equal(mapProgressToStatus('Đã xong 10/03/2026'), 'Đã xong');
  assert.equal(mapProgressToStatus('Tiếp tục theo dõi'), 'Tiếp tục theo dõi');
  assert.equal(mapProgressToStatus('Đang thực hiện'), 'Đang xử lý');
  assert.equal(mapProgressToStatus('Chờ vật tư'), 'Chờ vật tư');
});

test('computeDashboardKPIs enforces strict denominator for on-time rate', () => {
  const wos: WorkOrder[] = [
    makeWO({ id: '1', status: 'Đã xong', workType: 'Kế hoạch' }), // no dueDate/completedDate
    makeWO({ id: '2', status: 'Tiếp tục theo dõi', workType: 'Sự cố', isCarryover: true }),
    makeWO({ id: '3', status: 'Chờ vật tư', workType: 'Sự cố', isCarryover: true }),
  ];

  const kpiNoDates = computeDashboardKPIs(wos);
  assert.equal(kpiNoDates.total, 3);
  assert.equal(kpiNoDates.completed, 1);
  assert.equal(kpiNoDates.monitoring, 1);
  assert.equal(kpiNoDates.unfinished, 1);
  assert.equal(kpiNoDates.carryover, 2);
  assert.equal(kpiNoDates.onTimeRatePercent, null);
  assert.equal(kpiNoDates.onTimeDenominator, 0);

  const wosWithDates: WorkOrder[] = [
    ...wos,
    makeWO({
      id: '4',
      status: 'Đã xong',
      dueDate: '10/10/2026',
      completedDate: '09/10/2026',
    }),
    makeWO({
      id: '5',
      status: 'Đã xong',
      dueDate: '10/10/2026',
      completedDate: '12/10/2026',
    }),
  ];
  const kpiWithDates = computeDashboardKPIs(wosWithDates);
  assert.equal(kpiWithDates.onTimeDenominator, 2);
  assert.equal(kpiWithDates.onTimeRatePercent, 50);
});

test('detectAnomalies flags invalid dates, unfinished-with-date, stale backlog, and duplicates', () => {
  const ref = new Date('2026-11-10T00:00:00Z');
  const wos: WorkOrder[] = [
    makeWO({ id: 'A1', recordedDate: '31/04/2026', status: 'Đang xử lý' }),
    makeWO({ id: 'A2', recordedDate: '01/05/2026', status: 'Đang xử lý', completedDate: '05/05/2026' }),
    makeWO({ id: 'A3', recordedDate: '02/04/2024', status: 'Chờ vật tư' }),
    makeWO({ id: 'A4', equipmentCode: 'AHU-C-05', recordedDate: '12/05/2026', content: 'Hư van điện từ nước lạnh' }),
    makeWO({ id: 'A5', equipmentCode: 'AHU-C-05', recordedDate: '12/05/2026', content: 'Hư van điện từ nước lạnh' }),
  ];

  const flags = detectAnomalies(wos, ref);
  assert.ok(flags.some((f) => f.type === 'INVALID_DATE' && f.workOrderId === 'A1'));
  assert.ok(flags.some((f) => f.type === 'UNFINISHED_WITH_DATE' && f.workOrderId === 'A2'));
  assert.ok(flags.some((f) => f.type === 'STALE_BACKLOG' && f.workOrderId === 'A3'));
  assert.ok(flags.some((f) => f.type === 'DUPLICATE_CANDIDATE' && f.workOrderId === 'A5'));
});

test('parseMarkdownReport extracts work orders, chiller measurements, and official docs', () => {
  const sampleMd = `
# BÁO CÁO TUẦN 01 THÁNG 06.2026
Từ ngày 01/06/2026 đến ngày 07/06/2026

| TT | Nội dung | Cơ sở | Tiến độ | Ngày |
| --- | --- | --- | --- | --- |
| 1 | AHU-C-05: Hư van điều khiển nước lạnh tại tầng 2 | Phát sinh | Chờ vật tư | 12/05/2026 |
| 2 | Thay đèn LED phòng CIP 1.4.7 | Định kỳ | Đã xong 05/06/2026 | 03/06/2026 |

## Theo dõi thông số Chiller
- Chiller 1: Evap App = 1.4 °C, Cond App = 2.1 °C, pH = 8.4
- Chiller 3: Evap App = 1.9 °C, Cond App = 3.6 °C, pH = 8.9

## Công văn chỉ đạo
- CV 123/TTKTG-KT ngày 02/06/2026: Tăng cường kiểm tra hệ thống HVAC mùa cao điểm.
`;
  const parsed = parseMarkdownReport(sampleMd, 'BAO_CAO_TUAN_01_THANG_06.2026.md');
  assert.equal(parsed.workOrders.length, 2);
  assert.equal(parsed.workOrders[0].equipmentCode, 'AHU-C-05');
  assert.equal(parsed.workOrders[0].systemGroup, 'hvac');
  assert.equal(parsed.workOrders[0].status, 'Chờ vật tư');
  assert.equal(parsed.workOrders[1].status, 'Đã xong');
  assert.ok(parsed.measurements.length >= 2);
  assert.ok(parsed.documents.length >= 1);
});
