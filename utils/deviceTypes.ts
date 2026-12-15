// ==================== DEVICE TYPE REGISTRY ====================
// Room count is parsed from the deviceId: first 3 chars = type, next 2 = room count
// Example: EMS04260101 → type=ems, rooms=4 | MLH06250101 → type=mlh, rooms=6
//
// Only add new types here for sensors, relays, colors, and settings tabs.
// Room count is always auto-detected from the deviceId itself.

export interface DeviceTypeConfig {
  prefix: string
  rooms: number
  label: string
  shortLabel: string
  color: string
  badgeBg: string
  roomLabel: string    // "Room" for EMS, "Machine" for MLH
  sensors: ('temp' | 'humidity' | 'co2' | 'o2' | 'c2h4')[]
  relays: ('sov' | 'exhaust' | 'compressor')[]
settingsTabs: ('timings' | 'manual' | 'pump' | 'recipes' | 'limits' | 'enabled-rooms' | 'unit-time' | 'calibration')[]
}

// Base configs — rooms is a fallback; actual room count comes from deviceId
export const DEVICE_TYPES: Record<string, DeviceTypeConfig> = {
 ems: {
    prefix: 'ems',
    rooms: 4, // fallback if digits missing
    label: 'Ethylene Management System',
    shortLabel: 'EMS',
    color: '#2B8DB8',
    badgeBg: 'bg-[#2B8DB8]',
    roomLabel: 'Room',
    sensors: ['temp', 'co2', 'o2', 'c2h4'],
    relays: ['sov', 'exhaust'],
    settingsTabs: ['timings', 'manual', 'pump', 'recipes', 'limits'],
  },
  mlh: {
    prefix: 'mlh',
    rooms: 6, // fallback if digits missing
    label: 'Cold Room Management System',
    shortLabel: 'MLH',
    color: '#2D7D46',
    badgeBg: 'bg-emerald-700',
    roomLabel: 'Machine',
    sensors: ['temp', 'humidity'],
    relays: ['compressor', 'sov'],
    settingsTabs: ['timings', 'manual', 'calibration', 'enabled-rooms', 'limits'],
  },
  csm: {
    prefix: 'csm',
    rooms: 2, // fallback if digits missing
    label: 'CSM System',
    shortLabel: 'CSM',
    color: '#7C3AED',
    badgeBg: 'bg-violet-700',
    roomLabel: 'Unit',
    sensors: ['temp', 'humidity'],
    relays: ['compressor', 'sov'],
    settingsTabs: ['timings', 'manual', 'unit-time', 'calibration', 'limits'],
  },
  mlh500: {
    prefix: 'mlh500',
    rooms: 6, // fallback if digits missing
    label: 'Cold Room Management System 500',
    shortLabel: 'MLH500',
    color: '#1D6B35',
    badgeBg: 'bg-green-800',
    roomLabel: 'Machine',
    sensors: ['temp', 'humidity', 'vfd'],
    relays: ['compressor1', 'compressor2', 'fan'],
    settingsTabs: ['timings', 'manual', 'calibration', 'enabled-rooms', 'limits'],
  },
  // ── Add future device types below ──────────────────────────────
  // xyz: {
  //   prefix: 'xyz',
  //   rooms: 8, // fallback
  //   label: 'My New System',
  //   shortLabel: 'XYZ',
  //   color: '#7C3AED',
  //   badgeBg: 'bg-violet-700',
  //   sensors: ['temp', 'humidity', 'co2'],
  //   relays: ['sov', 'compressor'],
  //   settingsTabs: ['timings', 'manual', 'enabled-rooms', 'limits'],
  // },
}

/**
 * Parse room count from deviceId characters 4-5 (zero-indexed 3-4).
 * EMS04260101 → 04 → 4 rooms
 * MLH06250101 → 06 → 6 rooms
 * XYZ08250101 → 08 → 8 rooms
 * Returns null if digits can't be parsed.
 */
function detectPrefix(deviceId: string): string {
  const id = (deviceId || '').toLowerCase()
  if (id.startsWith('mlh500')) return 'mlh500'
  return id.slice(0, 3)
}

function parseRoomCount(deviceId: string): number | null {
  if (!deviceId || deviceId.length < 5) return null
  const prefixLen = detectPrefix(deviceId).length
  const digits = deviceId.slice(prefixLen, prefixLen + 2)
  const num = parseInt(digits, 10)
  return isNaN(num) || num <= 0 ? null : num
}

// Detect device type from deviceId prefix + parse room count from digits
export function getDeviceType(deviceId: string): DeviceTypeConfig {
  const prefix = detectPrefix(deviceId)
  const base = DEVICE_TYPES[prefix] ?? DEVICE_TYPES['ems']
  const roomCount = parseRoomCount(deviceId)
  return {
    ...base,
    rooms: roomCount ?? base.rooms,
  }
}

// Check if a deviceId belongs to a specific type
export function isDeviceType(deviceId: string, type: string): boolean {
  if (type.toLowerCase() === 'mlh' && deviceId.toLowerCase().startsWith('mlh500')) return false
  return deviceId.toLowerCase().startsWith(type.toLowerCase())
}

// Get room labels for a device type
export function getRoomLabels(deviceType: DeviceTypeConfig): string[] {
  const label = deviceType.roomLabel || 'Room'
  return Array.from({ length: deviceType.rooms }, (_, i) => `${label} ${i + 1}`)
}

// Get room IDs for a device type (backend format)
export function getRoomIds(deviceType: DeviceTypeConfig): string[] {
  return Array.from({ length: deviceType.rooms }, (_, i) => `room-${i + 1}`)
}

// ==================== PER-UNIT FEATURES ====================
// Exact device IDs only - every other unit keeps its current screens unchanged.

// MLH500 units with the DEFROST relay + defrost cycle (no VFD, no compressor cycle time)
export const DEFROST_UNITS: string[] = ['MLH50006260104']
// Machines that have a DEFROST relay on those units
export const DEFROST_MACHINES = 3
// MLH250 units with the compressor cycle time (one compressor per machine)
export const MLH250_CYCLE_UNITS: string[] = ['MLH06260101']

export function isDefrostUnit(deviceId: string): boolean {
  return DEFROST_UNITS.includes((deviceId || '').toUpperCase())
}

export function hasMlh250Cycle(deviceId: string): boolean {
  return MLH250_CYCLE_UNITS.includes((deviceId || '').toUpperCase())
}
