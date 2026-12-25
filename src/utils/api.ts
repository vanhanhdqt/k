import type { SystemGroupId, UserRole, WorkStatus } from '../types/operations';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị hệ thống',
  leader: 'Đội trưởng / Lãnh đạo',
  operator: 'Nhân viên vận hành',
  technician: 'Kỹ thuật viên bảo trì',
  viewer: 'Người xem / Thanh tra',
};

export const STATUS_DOT_COLOR: Record<WorkStatus, string> = {
  'Đã xong': 'bg-emerald-600',
  'Tiếp tục theo dõi': 'bg-amber-500',
  'Đang xử lý': 'bg-blue-600',
  'Chờ vật tư': 'bg-orange-600',
  'Chờ nhà thầu': 'bg-purple-600',
  'Tạm dừng': 'bg-slate-500',
  'Mới': 'bg-sky-600',
};

export const STATUS_TEXT_COLOR: Record<WorkStatus, string> = {
  'Đã xong': 'text-emerald-700',
  'Tiếp tục theo dõi': 'text-amber-700',
  'Đang xử lý': 'text-blue-700',
  'Chờ vật tư': 'text-orange-700',
  'Chờ nhà thầu': 'text-purple-700',
  'Tạm dừng': 'text-slate-600',
  'Mới': 'text-sky-700',
};

export const SYSTEM_GROUP_SHORT: Record<SystemGroupId, string> = {
  power_lighting: 'Điện nguồn & Chiếu sáng',
  hvac: 'Điều hòa (HVAC)',
  water_fire: 'Cấp nước & PCCC',
  elevator: 'Thang máy / Cuốn',
  bms: 'Điều khiển BMS',
  other: 'Hệ thống khác',
};

export async function apiRequest<T>(
  url: string,
  role: UserRole,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-user-role': role,
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Lỗi HTTP ${res.status}`);
  }
  return data as T;
}
