'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { getUser, isSubAdmin, isSupervisor } from '@/utils/auth'
import AddSupervisorModal from '@/components/AddSupervisorModal'
import { getDeviceType, isDefrostUnit, hasMlh250Cycle, DEFROST_MACHINES } from '@/utils/deviceTypes'
import { useIoT } from '@/utils/useIoT'

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'https://cpanel.backend.mechair.co.in/api'

// ─── Types ────────────────────────────────────────────────────────────────────
type TimeUnit = 'sec' | 'min' | 'hr'
interface TimingField { value: number; unit: TimeUnit }

// EMS types
type EmsTabType = 'timings' | 'manual' | 'pump' | 'recipes' | 'limits'
type EmsRoomType = string
interface EmsRoomSettings {
  c2h4TriggerDiff: number; co2Setpoint: number; co2TriggerDiff: number
  sovOnTime: TimingField; sovStartDelay: TimingField; exhaustFanOn: TimingField; exhaustFanOff: TimingField
}
interface EmsManualSettings { manualSovOnTime: TimingField; manualExhaustFanOnTime: TimingField }
interface EmsPumpSettings { pumpEnable: boolean; pumpOnTime: TimingField; pumpOffTime: TimingField }
interface RecipeStep { days: number; c2h4_ppm: number }
interface Recipe { id: string; name: string; steps: RecipeStep[] }

// MLH types
type MlhTabType = 'timings' | 'manual' | 'cycle' | 'defrost' | 'calibration' | 'enabled-rooms' | 'limits'
type MlhRoomType = string
interface MlhRoomSettings {
  compDelayTime: TimingField
  tempSetpoint: number; tempTriggerDiff: number
  humiditySetpoint: number; humidityTriggerDiff: number
}
interface MlhManualSettings { manualCompressorOnTime: TimingField; manualSovOnTime: TimingField }

// MLH500 types
interface Mlh500RoomSettings {
  comp1DelayTime: TimingField; comp2DelayTime: TimingField
  comp1TempSetpoint: number; comp1TempTriggerDiff: number
  comp2TempSetpoint: number; comp2TempTriggerDiff: number
  comp2HumidSetpoint: number; comp2HumidTriggerDiff: number
}
interface Mlh500ManualSettings { manualFanOnTime: TimingField; manualComp1OnTime: TimingField; manualComp2OnTime: TimingField }
interface Mlh500CycleSettings { comp1Enabled: boolean; comp2Enabled: boolean; comp1OnTime: TimingField; comp1OffTime: TimingField; comp2OnTime: TimingField; comp2OffTime: TimingField }

// ─── Defaults ─────────────────────────────────────────────────────────────────
const defaultEmsSettings: EmsRoomSettings = {
  c2h4TriggerDiff: 0.5, co2Setpoint: 1000, co2TriggerDiff: 100,
  sovOnTime: { value: 30, unit: 'sec' }, sovStartDelay: { value: 0, unit: 'sec' },
  exhaustFanOn: { value: 45, unit: 'sec' }, exhaustFanOff: { value: 90, unit: 'sec' },
}
const defaultEmsManual: EmsManualSettings = {
  manualSovOnTime: { value: 15, unit: 'sec' }, manualExhaustFanOnTime: { value: 15, unit: 'sec' },
}
const defaultEmsPump: EmsPumpSettings = {
  pumpEnable: false, pumpOnTime: { value: 30, unit: 'sec' }, pumpOffTime: { value: 60, unit: 'sec' },
}
const defaultMlhSettings: MlhRoomSettings = {
  compDelayTime: { value: 0, unit: 'sec' },
  tempSetpoint: 4.0, tempTriggerDiff: 1.0, humiditySetpoint: 90.0, humidityTriggerDiff: 5.0,
}
const defaultMlhManual: MlhManualSettings = {
  manualCompressorOnTime: { value: 30, unit: 'sec' }, manualSovOnTime: { value: 15, unit: 'sec' },
}
const mlhRooms: MlhRoomType[] = ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Room 5', 'Room 6']
const API = API_BASE

const defaultMlh500Settings: Mlh500RoomSettings = {
  comp1DelayTime: { value: 0, unit: 'sec' }, comp2DelayTime: { value: 0, unit: 'sec' },
  comp1TempSetpoint: 10.0, comp1TempTriggerDiff: 2.0,
  comp2TempSetpoint: 15.0, comp2TempTriggerDiff: 2.0,
  comp2HumidSetpoint: 35.0, comp2HumidTriggerDiff: 5.0,
}
const defaultMlh500Cycle: Mlh500CycleSettings = {
  comp1Enabled: true, comp2Enabled: true,
  comp1OnTime: { value: 2, unit: 'hr' }, comp1OffTime: { value: 30, unit: 'min' },
  comp2OnTime: { value: 2, unit: 'hr' }, comp2OffTime: { value: 30, unit: 'min' },
}
const defaultMlh500Manual: Mlh500ManualSettings = {
  manualFanOnTime: { value: 30, unit: 'sec' }, manualComp1OnTime: { value: 30, unit: 'sec' }, manualComp2OnTime: { value: 30, unit: 'sec' },
}

// CSM types
type CsmTabType = 'timings' | 'manual' | 'unit-time' | 'calibration' | 'limits'
interface CsmTimingsSettings {
  tempSetpoint1: number; tempSetpoint2: number; hyst1: number; hyst2: number
}
interface CsmManualSettings {
  unit1CompOnTime: TimingField; unit1ExhaustOnTime: TimingField
  unit2CompOnTime: TimingField; unit2ExhaustOnTime: TimingField
}
interface CsmUnitTimeSettings { compDelayValue: number; compDelayUnit: TimeUnit; cycleTimeValue: number; cycleTimeUnit: TimeUnit }
interface CsmCalibrationSettings { tempOffset: number; humidityOffset: number }
interface CsmLimitsSettings {
  recipientEmails: string[]; emailCooldown: TimingField
  phones: string[]; smsCooldown: TimingField
  tempHigh: number; tempLow: number; humidHigh: number; humidLow: number
  hooterOnTime: TimingField; hooterCooldown: TimingField
}
const defaultCsmTimings: CsmTimingsSettings = { tempSetpoint1: 20, tempSetpoint2: 25, hyst1: 5, hyst2: 5 }
const defaultCsmManual: CsmManualSettings = {
  unit1CompOnTime: { value: 30, unit: 'sec' }, unit1ExhaustOnTime: { value: 30, unit: 'sec' },
  unit2CompOnTime: { value: 30, unit: 'sec' }, unit2ExhaustOnTime: { value: 30, unit: 'sec' },
}
const defaultCsmUnitTime: CsmUnitTimeSettings = { compDelayValue: 4, compDelayUnit: 'hr', cycleTimeValue: 4, cycleTimeUnit: 'hr' }
const defaultCsmCalibration: CsmCalibrationSettings = { tempOffset: 0, humidityOffset: 0 }
const defaultCsmLimits: CsmLimitsSettings = {
  recipientEmails: [], emailCooldown: { value: 30, unit: 'min' },
  phones: [], smsCooldown: { value: 30, unit: 'min' },
  tempHigh: 30, tempLow: -5, humidHigh: 90, humidLow: 30,
  hooterOnTime: { value: 30, unit: 'sec' }, hooterCooldown: { value: 5, unit: 'min' },
}

const INITIAL_RECIPES: Recipe[] = [
  { id: 'potato', name: 'POTATO', steps: Array.from({ length: 10 }, (_, i) => ({ days: 3, c2h4_ppm: parseFloat(((i + 1) * 0.5).toFixed(1)) })) },
  { id: 'onion', name: 'ONION', steps: Array.from({ length: 5 }, (_, i) => ({ days: 3, c2h4_ppm: parseFloat(((i + 1) * 0.5).toFixed(1)) })) },
  { id: 'hffh', name: 'HFFH', steps: Array.from({ length: 7 }, (_, i) => ({ days: 3, c2h4_ppm: parseFloat(((i + 1) * 0.5).toFixed(1)) })) },
]
const EMS_ROOM_ID_MAP: Record<EmsRoomType, string> = { 'Room 1': 'room-1', 'Room 2': 'room-2', 'Room 3': 'room-3', 'Room 4': 'room-4' }
const DEFAULT_ROOM_ASSIGNMENTS: Record<EmsRoomType, string> = { 'Room 1': 'ONION', 'Room 2': 'POTATO', 'Room 3': 'POTATO', 'Room 4': 'POTATO' }

// ─── Icons ────────────────────────────────────────────────────────────────────
const SpinnerIcon = () => <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" /></svg>
const CheckIcon = () => <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" /></svg>
const ChevronLeftIcon = () => <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>

// ─── API helpers ───────────────────────────────────────────────────────────────
async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`)
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status}`)
  return (await res.json()).data
}
async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status}`)
  return (await res.json()).data
}

// ─── Shared field components ───────────────────────────────────────────────────
function SetpointRow({ label, value, unit, step, min, max, onChange, readOnly }: {
  label: string; value: number; unit: string; step?: number; min?: number; max?: number; onChange: (v: string) => void; readOnly?: boolean
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
      <label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">{label}</label>
      <div className="flex items-center gap-2">
        <input type="number" inputMode="numeric" value={value} step={step ?? 1} min={min} max={max}
          onChange={e => { if (e.target.value === '' || e.target.value === '-') { onChange('0'); return; } const v = step && step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10); if (isNaN(v)) return; if (min !== undefined && v < min) return; if (max !== undefined && v > max) return; onChange(String(v)) }}
          readOnly={readOnly} disabled={readOnly}
          className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
        <span className="bg-[#2B8DB8] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">{unit}</span>
      </div>
    </div>
  )
}

function TimingRow({ label, field, onChange, wide, readOnly, max }: {
  label: string; field: TimingField; onChange: (v: Partial<TimingField>) => void; wide?: boolean; readOnly?: boolean; max?: number
}) {
  const [open, setOpen] = useState(false)
  const units: TimeUnit[] = ['sec', 'min', 'hr']
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
      <label className={`text-gray-700 text-sm sm:text-base font-medium sm:shrink-0 ${wide ? 'sm:w-56' : 'sm:w-48'}`}>{label}</label>
      <div className="flex items-center gap-2">
        <input type="number" min={0} max={max ?? 999} value={field.value}
          onChange={e => { if (e.target.value === '') { onChange({ value: 0 }); return; } const v = parseInt(e.target.value, 10); if (isNaN(v) || v < 0 || v > (max ?? 999)) return; onChange({ value: v }) }}
          readOnly={readOnly} disabled={readOnly}
          className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
        <div className="relative">
          <button type="button" onClick={() => !readOnly && setOpen(o => !o)} onBlur={() => setTimeout(() => setOpen(false), 150)} disabled={readOnly}
            className={`flex items-center gap-1.5 bg-[#2B8DB8] text-white text-sm font-bold pl-4 pr-3 py-2.5 rounded-xl min-w-[72px] justify-center ${readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
            {field.unit}
            <svg className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M19 9l-7 7-7-7" /></svg>
          </button>
          {open && !readOnly && (
            <div className="absolute top-full left-0 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden">
              {units.map(u => (
                <button key={u} type="button" onMouseDown={() => { onChange({ unit: u }); setOpen(false) }}
                  className={`w-full text-center py-2 text-sm font-semibold transition-colors ${field.unit === u ? 'bg-[#2B8DB8] text-white' : 'text-gray-700 hover:bg-[#2B8DB8]/10'}`}>{u}</button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function SaveButton({ saving, saved, onClick, disabled }: { saving: boolean; saved: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={saving || disabled}
      className={`flex items-center gap-2 px-10 py-3 rounded-xl text-white text-base font-semibold transition-all duration-200 shadow-md disabled:opacity-60 ${saved ? 'bg-[#2B8DB8] scale-95' : 'bg-[#7EC8E3] hover:bg-[#6ab8d6] active:scale-95'}`}>
      {saving ? <SpinnerIcon /> : <CheckIcon />}
      {saving ? 'Saving…' : saved ? 'Saved!' : 'Save Settings'}
    </button>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// EMS SETTINGS TABS
// ═══════════════════════════════════════════════════════════════════════════════

function EmsTimingsTab({ activeRoom, deviceId, readOnly }: { activeRoom: EmsRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [settings, setSettings] = useState<Record<EmsRoomType, EmsRoomSettings>>(Object.fromEntries(emsRooms.map(r => [r, { ...defaultEmsSettings }])) as Record<EmsRoomType, EmsRoomSettings>)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiGet<{ settings: Record<EmsRoomType, EmsRoomSettings> }>(`/devices/${deviceId}/settings/timings`)
      .then(data => { if (data?.settings) setSettings(prev => ({ ...prev, ...data.settings })) })
      .catch(() => setError('Failed to load timings.'))
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      // Firmware publishes { "settings": { "Room 1": {...}, ... } }
      const incoming = payload?.settings ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          emsRooms.forEach(room => {
            if (incoming[room]) updated[room] = { ...prev[room], ...incoming[room] }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/timings`, { settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-5">
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Setpoints</p>
<div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
            <label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">C2H4 Trigger Diff:</label>
            <div className="flex items-center gap-2">
              <input type="text" inputMode="decimal" value={cur.c2h4TriggerDiff} readOnly={readOnly} disabled={readOnly}
                onChange={e => { const raw = e.target.value; if (raw === '' || raw === '0' || raw === '0.' || /^\d*\.?\d?$/.test(raw)) { const v = parseFloat(raw); if (raw === '' || raw === '0' || raw === '0.') { setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], c2h4TriggerDiff: raw as any } })); return; } if (!isNaN(v) && v >= 0 && v <= 50) setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], c2h4TriggerDiff: parseFloat(v.toFixed(1)) } })) } }}
                onBlur={e => { const v = parseFloat(e.target.value); setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], c2h4TriggerDiff: isNaN(v) ? 0 : parseFloat(v.toFixed(1)) } })) }}
                className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
              <span className="bg-[#2B8DB8] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">ppm</span>
            </div>
          </div>
          <SetpointRow label="CO2 Setpoint:" value={cur.co2Setpoint} unit="ppm" min={0} max={50000} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], co2Setpoint: parseFloat(v) || 0 } }))} />
          <SetpointRow label="CO2 Trigger Diff:" value={cur.co2TriggerDiff} unit="ppm" min={0} max={50000} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], co2TriggerDiff: parseFloat(v) || 0 } }))} />
        </div>
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Timings</p>
          <TimingRow label="SOV Start Delay:" field={cur.sovStartDelay} readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], sovStartDelay: { ...p[activeRoom].sovStartDelay, ...u } } }))} />
          <TimingRow label="SOV ON Time:" field={cur.sovOnTime} readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], sovOnTime: { ...p[activeRoom].sovOnTime, ...u } } }))} />
          <TimingRow label="Exhaust Fan ON:" field={cur.exhaustFanOn} readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], exhaustFanOn: { ...p[activeRoom].exhaustFanOn, ...u } } }))} />
          <TimingRow label="Exhaust Fan OFF:" field={cur.exhaustFanOff} readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], exhaustFanOff: { ...p[activeRoom].exhaustFanOff, ...u } } }))} />
        </div>
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function EmsManualTab({ activeRoom, deviceId, readOnly }: { activeRoom: EmsRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [settings, setSettings] = useState<Record<EmsRoomType, EmsManualSettings>>(Object.fromEntries(emsRooms.map(r => [r, { ...defaultEmsManual }])) as Record<EmsRoomType, EmsManualSettings>)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    apiGet<{ manualSettings: Record<EmsRoomType, EmsManualSettings> }>(`/devices/${deviceId}/settings/manual-timings`)
      .then(data => { if (data?.manualSettings) setSettings(prev => ({ ...prev, ...data.manualSettings })) })
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/manual-timings`],
    useCallback(({ payload }) => {
      // Firmware publishes { "manualSettings": { "Room 1": {...}, ... } }
      const incoming = payload?.manualSettings ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          emsRooms.forEach(room => {
            if (incoming[room]) updated[room] = { ...prev[room], ...incoming[room] }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/manual-timings`, { manualSettings: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }
  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <div className="space-y-5">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Manual Timings</p>
        <TimingRow label="Manual SOV ON Time:" field={cur.manualSovOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualSovOnTime: { ...p[activeRoom].manualSovOnTime, ...u } } }))} />
        <TimingRow label="Manual Exhaust Fan ON:" field={cur.manualExhaustFanOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualExhaustFanOnTime: { ...p[activeRoom].manualExhaustFanOnTime, ...u } } }))} />
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function EmsPumpTab({ activeRoom, deviceId, readOnly }: { activeRoom: EmsRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [settings, setSettings] = useState<Record<EmsRoomType, EmsPumpSettings>>(Object.fromEntries(emsRooms.map(r => [r, { ...defaultEmsPump }])) as Record<EmsRoomType, EmsPumpSettings>)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    apiGet<{ pumpSettings: Record<EmsRoomType, EmsPumpSettings> }>(`/devices/${deviceId}/settings/pump`)
      .then(data => { if (data?.pumpSettings) setSettings(prev => ({ ...prev, ...data.pumpSettings })) })
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/pump`],
    useCallback(({ payload }) => {
      // Firmware publishes { "pumpSettings": { "Room 1": {...}, ... } }
      const incoming = payload?.pumpSettings ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          emsRooms.forEach(room => {
            if (incoming[room]) updated[room] = { ...prev[room], ...incoming[room] }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/pump`, { pumpSettings: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }
  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <div className="space-y-5 max-w-md">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Pump Controls</p>
        <div className="flex items-center gap-3">
          <label className="text-gray-700 text-base font-medium w-48 shrink-0">Pump Enable:</label>
          <button onClick={() => !readOnly && setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], pumpEnable: !p[activeRoom].pumpEnable } }))} disabled={readOnly}
            className={`relative w-14 h-8 rounded-full transition-colors focus:outline-none ${readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'} ${cur.pumpEnable ? 'bg-[#5A7C8C]' : 'bg-gray-300'}`}>
            <span className={`absolute top-1 left-1 bg-white w-6 h-6 rounded-full transition-transform shadow-sm ${cur.pumpEnable ? 'translate-x-6' : 'translate-x-0'}`} />
          </button>
        </div>
        <TimingRow label="Pump ON Time:" field={cur.pumpOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], pumpOnTime: { ...p[activeRoom].pumpOnTime, ...u } } }))} />
        <TimingRow label="Pump OFF Time:" field={cur.pumpOffTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], pumpOffTime: { ...p[activeRoom].pumpOffTime, ...u } } }))} />
      </div>
      {!readOnly && <div className="pt-8"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function EmsRecipesTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [recipes, setRecipes] = useState<Recipe[]>(INITIAL_RECIPES)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [view, setView] = useState<'assignment' | 'select' | 'detail'>('assignment')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
const [assignments, setAssignments] = useState<Record<EmsRoomType, string>>(
    Object.fromEntries(emsRooms.map(r => [r, 'None'])) as Record<EmsRoomType, string>
  )
  useEffect(() => {
    Promise.all([
      apiGet<{ recipes: Recipe[] }>(`/devices/${deviceId}/recipes`),
      apiGet<{ assignments: Array<{ roomId: string; recipeId: string | null }> }>(`/devices/${deviceId}/room-recipe`)
    ]).then(([recData, assData]) => {
      const recipeList = recData?.recipes?.length ? recData.recipes : INITIAL_RECIPES
      if (recData?.recipes?.length) setRecipes(recData.recipes)
      // Lambda returns { assignments: [{roomId:"room-1", recipeId:"potato"}, ...] }
      if (Array.isArray(assData?.assignments)) {
        const mapped = { ...DEFAULT_ROOM_ASSIGNMENTS }
        assData.assignments.forEach(entry => {
          const roomEntry = Object.entries(EMS_ROOM_ID_MAP).find(([, id]) => id === entry.roomId)
          if (!roomEntry || !entry.recipeId) return
          const room = roomEntry[0] as EmsRoomType
          // Match by id OR name, case-insensitive (ESP32 sends lowercased name)
          const needle = String(entry.recipeId).toLowerCase()
          const match = recipeList.find(r =>
            r.id.toLowerCase() === needle || r.name.toLowerCase() === needle
          )
          if (match) mapped[room] = match.name
          else mapped[room] = 'None'
        })
        setAssignments(mapped)
      }
    }).finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket — recipes catalog
  useIoT(
    [`devices/${deviceId}/recipes`],
    useCallback(({ payload }) => {
      // Firmware publishes { "recipes": [...] }
      const incoming = payload?.recipes
      if (Array.isArray(incoming) && incoming.length > 0) {
        setRecipes(incoming)
      }
    }, [])
  )

  // Live updates from device via IoT WebSocket — room recipe assignments
  useIoT(
    [`devices/${deviceId}/room-recipe`],
    useCallback(({ payload }) => {
      // Firmware publishes { "assignments": [{"roomId":"room-1","recipeId":"potato"},...] }
      const incoming = payload?.assignments
      if (Array.isArray(incoming)) {
        setAssignments(prev => {
          const mapped = { ...prev }
          incoming.forEach((entry: { roomId?: string; recipeId?: string | null }) => {
            const roomEntry = Object.entries(EMS_ROOM_ID_MAP).find(([, id]) => id === entry.roomId)
            if (!roomEntry) return
            const room = roomEntry[0] as EmsRoomType
            if (!entry.recipeId) {
              mapped[room] = 'None'
              return
            }
            // Match by id OR name, case-insensitive (ESP32 sends lowercased name)
            const needle = String(entry.recipeId).toLowerCase()
            const match = recipes.find(r =>
              r.id.toLowerCase() === needle || r.name.toLowerCase() === needle
            )
            mapped[room] = match ? match.name : 'None'
          })
          return mapped
        })
      }
    }, [recipes])
  )

  const persistRecipes = async (updated: Recipe[]) => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/recipes`, { recipes: updated }); setSaved(true); setTimeout(() => setSaved(false), 2000); return true }
    catch (_e) { return false } finally { setSaving(false) }
    }

  const saveAssignments = async () => {
    const payload = emsRooms.map(room => ({ roomId: EMS_ROOM_ID_MAP[room], recipeId: recipes.find(r => r.name === assignments[room])?.id ?? null }))
    try { setSaving(true); await apiPost(`/devices/${deviceId}/room-recipe`, { assignments: payload }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>

  if (view === 'assignment') return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-6">
      <div className="grid grid-cols-2 gap-x-10 gap-y-5">
        {emsRooms.map(room => (
          <div key={room}>
            <label className="text-sm font-semibold text-gray-700 block mb-1.5">{room}:</label>
            <select value={assignments[room]} onChange={e => !readOnly && setAssignments(p => ({ ...p, [room]: e.target.value }))} disabled={readOnly}
              className="w-full appearance-none rounded-xl border-2 border-[#2B8DB8] bg-gray-50 px-3 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none">
              <option value="None">None</option>
              {recipes.map(r => <option key={r.id}>{r.name}</option>)}
            </select>
          </div>
        ))}
      </div>
      {!readOnly && (
        <div className="flex gap-3 flex-wrap">
          <button onClick={() => { setEditingId(null); setIsNew(true); setView('detail') }} className="flex items-center gap-2 rounded-xl bg-[#2B8DB8] px-5 py-2.5 text-sm font-semibold text-white">+ Add Recipe</button>
          <button onClick={() => setView('select')} className="flex items-center gap-2 rounded-xl bg-[#2B8DB8] px-5 py-2.5 text-sm font-semibold text-white">✏ Edit Recipe</button>
          <button onClick={saveAssignments} disabled={saving} className="flex items-center gap-2 rounded-xl bg-[#4CAF82] hover:bg-[#3d9e72] px-5 py-2.5 text-sm font-semibold text-white ml-auto disabled:opacity-60">
            {saving ? <SpinnerIcon /> : <CheckIcon />}{saving ? 'Saving…' : saved ? 'Saved!' : 'Save'}
          </button>
        </div>
      )}
    </div>
  )

  if (view === 'select') return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-4">
      <h3 className="text-center text-lg font-bold text-gray-800">Select Recipe to Edit</h3>
      {recipes.map(r => <button key={r.id} onClick={() => { setEditingId(r.id); setIsNew(false); setView('detail') }} className="w-full rounded-xl bg-[#4A90D9] hover:bg-[#2B8DB8] px-5 py-3 text-sm font-semibold text-white text-left">{r.name} ({r.steps.length} steps)</button>)}
      <button onClick={() => setView('assignment')} className="flex items-center gap-1 rounded-xl bg-gray-400 hover:bg-gray-500 px-5 py-2.5 text-sm font-semibold text-white"><ChevronLeftIcon /> Back</button>
    </div>
  )

  const activeRecipe = editingId ? recipes.find(r => r.id === editingId) ?? { id: '', name: '', steps: [] } : { id: `recipe-${Date.now()}`, name: '', steps: [] }
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <RecipeDetail recipe={activeRecipe} isNew={isNew} saving={saving} saved={saved}
        onBack={() => setView(isNew ? 'assignment' : 'select')}
        onSave={async updated => {
          const next = recipes.find(r => r.id === updated.id) ? recipes.map(r => r.id === updated.id ? updated : r) : [...recipes, updated]
          if (await persistRecipes(next)) { setRecipes(next); setView('assignment') }
        }}
        onDelete={async id => {
          const next = recipes.filter(r => r.id !== id)
          if (await persistRecipes(next)) { setRecipes(next); setView('assignment') }
        }} />
    </div>
  )
}

function RecipeDetail({ recipe, isNew, saving, saved, onBack, onSave, onDelete }: {
  recipe: Recipe; isNew: boolean; saving: boolean; saved: boolean
  onBack: () => void; onSave: (r: Recipe) => void; onDelete: (id: string) => void
}) {
  const [name, setName] = useState(recipe.name)
  const [steps, setSteps] = useState<RecipeStep[]>(recipe.steps.length > 0 ? recipe.steps : [{ days: 3, c2h4_ppm: 0.5 }])
  const updateStep = (i: number, field: keyof RecipeStep, val: number) => setSteps(steps.map((s, idx) => idx === i ? { ...s, [field]: val } : s))
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <input value={name} onChange={e => setName(e.target.value.toUpperCase())} placeholder="Recipe Name"
          className="rounded-xl border-2 border-[#2B8DB8] bg-gray-50 px-3 py-2 text-base font-bold text-gray-800 w-44 focus:outline-none" />
        <span className="text-sm font-semibold text-gray-500">Recipe — {steps.length} steps</span>
      </div>
      <div className="rounded-xl overflow-hidden border border-gray-200 overflow-x-auto">
        <table className="w-full text-sm min-w-[280px]">
          <thead><tr className="bg-[#4A90D9] text-white"><th className="py-2.5 px-4 text-center">Step</th><th className="py-2.5 px-4 text-center">Days</th><th className="py-2.5 px-4 text-center">C2H4 (ppm)</th><th className="py-2.5 px-3 w-10"></th></tr></thead>
          <tbody>
            {steps.map((step, i) => (
              <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                <td className="py-2 px-4 text-center font-semibold text-gray-700">{i === steps.length - 1 ? 'Final>' : i + 1}</td>
                <td className="py-2 px-4 text-center">{i === steps.length - 1 ? <span className="font-bold text-[#2B8DB8]">Final</span> : <input type="number" min={0} max={30} value={step.days} onChange={e => { const v = parseInt(e.target.value, 10); if (isNaN(v) || v < 0 || v > 30) return; updateStep(i, 'days', v) }}
 className="w-16 text-center rounded-lg border-2 border-[#2B8DB8] px-2 py-1 text-sm font-semibold bg-gray-50 focus:outline-none" />}</td>
                <td className="py-2 px-4 text-center"><input type="number" min={0} max={50} step={0.1} value={step.c2h4_ppm} onChange={e => { const v = parseFloat(parseFloat(e.target.value).toFixed(1)); if (isNaN(v) || v < 0 || v > 50) return; updateStep(i, 'c2h4_ppm', v) }} className="w-20 text-center rounded-lg border-2 border-[#2B8DB8] px-2 py-1 text-sm font-semibold bg-gray-50 focus:outline-none" /></td>
                <td className="py-2 px-3 text-center">{steps.length > 1 && <button onClick={() => setSteps(steps.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 font-bold text-xs">✕</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={() => steps.length < 10 && setSteps([...steps, { days: 3, c2h4_ppm: 0.5 }])} disabled={steps.length >= 10} className={`self-start text-sm font-semibold ${steps.length >= 10 ? 'text-gray-400' : 'text-[#4A90D9] hover:text-[#2B8DB8]'}`}>+ Add Step</button>
      <div className="flex items-center gap-3 flex-wrap">
        <button onClick={onBack} className="flex items-center gap-1 rounded-xl bg-gray-400 hover:bg-gray-500 px-5 py-2.5 text-sm font-semibold text-white"><ChevronLeftIcon /> Back</button>
        {!isNew && <button onClick={() => onDelete(recipe.id)} className="flex items-center gap-2 rounded-xl bg-red-500 hover:bg-red-600 px-5 py-2.5 text-sm font-semibold text-white">🗑 Delete</button>}
        <button onClick={() => onSave({ ...recipe, name, steps })} disabled={saving || !name.trim()} className="flex items-center gap-2 rounded-xl bg-[#4CAF82] hover:bg-[#3d9e72] px-5 py-2.5 text-sm font-semibold text-white ml-auto disabled:opacity-50">
          {saving ? <SpinnerIcon /> : <CheckIcon />}{saving ? 'Saving…' : saved ? 'Saved!' : 'Save'}
        </button>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// MLH SETTINGS TABS
// ═══════════════════════════════════════════════════════════════════════════════

function parseMlhTimings(raw: any, prev: MlhRoomSettings): MlhRoomSettings {
  return {
    compDelayTime: raw.compDelayValue !== undefined
      ? { value: raw.compDelayValue, unit: (['sec','min','hr'] as const)[raw.compDelayUnit ?? 0] }
      : raw.compDelayTime ?? prev.compDelayTime,
    tempSetpoint: raw.tempSetpoint ?? prev.tempSetpoint,
    tempTriggerDiff: raw.tempTriggerDiff ?? prev.tempTriggerDiff,
    humiditySetpoint: raw.humiditySetpoint ?? prev.humiditySetpoint,
    humidityTriggerDiff: raw.humidityTriggerDiff ?? prev.humidityTriggerDiff,
  }
}

function MlhTimingsTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const mlhRooms: MlhRoomType[] = ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Room 5', 'Room 6']
  const [settings, setSettings] = useState<Record<MlhRoomType, MlhRoomSettings>>(Object.fromEntries(mlhRooms.map(r => [r, { ...defaultMlhSettings }])) as Record<MlhRoomType, MlhRoomSettings>)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiGet<{ settings: Record<string, any> }>(`/devices/${deviceId}/settings/timings`)
      .then(data => {
        if (data?.settings) {
          setSettings(prev => {
            const updated = { ...prev }
            mlhRooms.forEach(room => {
              if (data.settings[room]) updated[room] = parseMlhTimings(data.settings[room], prev[room])
            })
            return updated
          })
        }
      })
      .catch(() => setError('Failed to load setpoints.'))
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      if (payload['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          mlhRooms.forEach(room => {
            if (payload[room]) updated[room] = parseMlhTimings(payload[room], prev[room])
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const handleSave = async () => {
    try {
      setSaving(true)
      const apiSettings: Record<string, any> = {}
      const unitMap: Record<string, number> = { sec: 0, min: 1, hr: 2 }
      Object.entries(settings).forEach(([room, s]) => {
        apiSettings[room] = {
          compDelayValue: s.compDelayTime.value,
          compDelayUnit: unitMap[s.compDelayTime.unit] ?? 0,
          tempSetpoint: s.tempSetpoint,
          tempTriggerDiff: s.tempTriggerDiff,
          humiditySetpoint: s.humiditySetpoint,
          humidityTriggerDiff: s.humidityTriggerDiff,
        }
      })
      await apiPost(`/devices/${deviceId}/settings/timings`, { settings: apiSettings })
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      <div className="space-y-5 mb-6">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Compressor</p>
        <TimingRow label="Comp Delay Time:" field={cur.compDelayTime} readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], compDelayTime: { ...p[activeRoom].compDelayTime, ...u } } }))} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-5">
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Temperature</p>
          <SetpointRow label="Temp Setpoint:" value={cur.tempSetpoint} unit="°C" step={0.1} min={-40} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], tempSetpoint: parseFloat(v) || 0 } }))} />
          <SetpointRow label="Temp Trigger Diff:" value={cur.tempTriggerDiff} unit="°C" step={0.1} min={0} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], tempTriggerDiff: parseFloat(v) || 0 } }))} />
        </div>
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Humidity</p>
          <SetpointRow label="Humidity Setpoint:" value={cur.humiditySetpoint} unit="%" step={0.1} min={0} max={100} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], humiditySetpoint: parseFloat(v) || 0 } }))} />
          <SetpointRow label="Humidity Trigger Diff:" value={cur.humidityTriggerDiff} unit="%" step={0.1} min={0} max={100} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], humidityTriggerDiff: parseFloat(v) || 0 } }))} />
        </div>
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function parseMlh500Timings(raw: any, prev: Mlh500RoomSettings): Mlh500RoomSettings {
  return {
    comp1DelayTime: raw.comp1DelayValue !== undefined ? { value: raw.comp1DelayValue, unit: (['sec','min','hr'] as const)[raw.comp1DelayUnit ?? 0] } : raw.comp1DelayTime ?? prev.comp1DelayTime,
    comp2DelayTime: raw.comp2DelayValue !== undefined ? { value: raw.comp2DelayValue, unit: (['sec','min','hr'] as const)[raw.comp2DelayUnit ?? 0] } : raw.comp2DelayTime ?? prev.comp2DelayTime,
    comp1TempSetpoint: raw.comp1TempSetpoint ?? prev.comp1TempSetpoint,
    comp1TempTriggerDiff: raw.comp1TempTriggerDiff ?? prev.comp1TempTriggerDiff,
    comp2TempSetpoint: raw.comp2TempSetpoint ?? prev.comp2TempSetpoint,
    comp2TempTriggerDiff: raw.comp2TempTriggerDiff ?? prev.comp2TempTriggerDiff,
    comp2HumidSetpoint: raw.comp2HumidSetpoint ?? prev.comp2HumidSetpoint,
    comp2HumidTriggerDiff: raw.comp2HumidTriggerDiff ?? prev.comp2HumidTriggerDiff,
  }
}

function Mlh500TimingsTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const unitMap: Record<string, number> = { sec: 0, min: 1, hr: 2 }
  const [settings, setSettings] = useState<Record<MlhRoomType, Mlh500RoomSettings>>(Object.fromEntries(mlhRooms.map(r => [r, { ...defaultMlh500Settings }])) as Record<MlhRoomType, Mlh500RoomSettings>)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    fetch(`${API}/devices/${deviceId}/settings/timings`).then(r => r.json()).then(data => {
      if (data.success && data.data?.settings) {
        setSettings(prev => { const updated = { ...prev }; for (const room of mlhRooms) { if (data.data.settings[room]) updated[room] = parseMlh500Timings(data.data.settings[room], prev[room]) } return updated })
      }
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }, [deviceId])
  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      const incoming = payload?.settings ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => { const u = { ...prev }; for (const room of mlhRooms) { if (incoming[room]) u[room] = parseMlh500Timings(incoming[room], prev[room]) } return u })
      }
    }, [])
  )
  const save = async () => {
    const payload: Record<string, any> = {}
    for (const room of mlhRooms) { const s = settings[room]; payload[room] = {
      comp1DelayValue: s.comp1DelayTime.value, comp1DelayUnit: unitMap[s.comp1DelayTime.unit] ?? 0,
      comp2DelayValue: s.comp2DelayTime.value, comp2DelayUnit: unitMap[s.comp2DelayTime.unit] ?? 0,
      comp1TempSetpoint: s.comp1TempSetpoint, comp1TempTriggerDiff: s.comp1TempTriggerDiff,
      comp2TempSetpoint: s.comp2TempSetpoint, comp2TempTriggerDiff: s.comp2TempTriggerDiff,
      comp2HumidSetpoint: s.comp2HumidSetpoint, comp2HumidTriggerDiff: s.comp2HumidTriggerDiff,
    }}
    await fetch(`${API}/devices/${deviceId}/settings/timings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: payload }) })
  }
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const handleSave = async () => { try { setSaving(true); await save(); setSaved(true); setTimeout(() => setSaved(false), 2000) } finally { setSaving(false) } }
  if (!loaded) return <div className="text-center py-8 text-gray-400">Loading...</div>
  const cur = settings[activeRoom]
  const set = (key: keyof Mlh500RoomSettings, val: any) => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], [key]: val } }))
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-6 items-start">
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Delay Timings</p>
          <TimingRow label="Comp1 Cooling Delay:" field={cur.comp1DelayTime} readOnly={readOnly} onChange={u => set('comp1DelayTime', { ...cur.comp1DelayTime, ...u })} />
          <TimingRow label="Comp2 Heating Delay:" field={cur.comp2DelayTime} readOnly={readOnly} onChange={u => set('comp2DelayTime', { ...cur.comp2DelayTime, ...u })} />
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest pt-3">Comp1 Cooling (Temperature)</p>
          <SetpointRow label="Temp Setpoint:" value={cur.comp1TempSetpoint} unit="°C" step={0.1} min={-40} max={60} readOnly={readOnly} onChange={v => set('comp1TempSetpoint', parseFloat(v) || 0)} />
          <SetpointRow label="Temp Trigger Diff:" value={cur.comp1TempTriggerDiff} unit="°C" step={0.1} min={0} max={60} readOnly={readOnly} onChange={v => set('comp1TempTriggerDiff', parseFloat(v) || 0)} />
        </div>
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Comp2 Heating (Temp + Humidity)</p>
          <SetpointRow label="Temp Setpoint:" value={cur.comp2TempSetpoint} unit="°C" step={0.1} min={-40} max={60} readOnly={readOnly} onChange={v => set('comp2TempSetpoint', parseFloat(v) || 0)} />
          <SetpointRow label="Temp Trigger Diff:" value={cur.comp2TempTriggerDiff} unit="°C" step={0.1} min={0} max={60} readOnly={readOnly} onChange={v => set('comp2TempTriggerDiff', parseFloat(v) || 0)} />
          <SetpointRow label="Humid Setpoint:" value={cur.comp2HumidSetpoint} unit="%" step={0.1} min={0} max={100} readOnly={readOnly} onChange={v => set('comp2HumidSetpoint', parseFloat(v) || 0)} />
          <SetpointRow label="Humid Trigger Diff:" value={cur.comp2HumidTriggerDiff} unit="%" step={0.1} min={0} max={100} readOnly={readOnly} onChange={v => set('comp2HumidTriggerDiff', parseFloat(v) || 0)} />
        </div>
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function Mlh500ManualTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const unitMap: Record<string, number> = { sec: 0, min: 1, hr: 2 }
  const [settings, setSettings] = useState<Record<MlhRoomType, Mlh500ManualSettings>>(Object.fromEntries(mlhRooms.map(r => [r, { ...defaultMlh500Manual }])) as Record<MlhRoomType, Mlh500ManualSettings>)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    fetch(`${API}/devices/${deviceId}/settings/manual-timings`).then(r => r.json()).then(data => {
      if (data.success && data.data?.manualSettings) {
        setSettings(prev => { const u = { ...prev }; for (const room of mlhRooms) { const raw = data.data.manualSettings[room]; if (raw) { u[room] = {
          manualFanOnTime: raw.manualFanOnValue !== undefined ? { value: raw.manualFanOnValue, unit: (['sec','min','hr'] as const)[raw.manualFanOnUnit ?? 0] } : raw.manualFanOnTime ?? prev[room].manualFanOnTime,
          manualComp1OnTime: raw.manualComp1OnValue !== undefined ? { value: raw.manualComp1OnValue, unit: (['sec','min','hr'] as const)[raw.manualComp1OnUnit ?? 0] } : raw.manualComp1OnTime ?? prev[room].manualComp1OnTime,
          manualComp2OnTime: raw.manualComp2OnValue !== undefined ? { value: raw.manualComp2OnValue, unit: (['sec','min','hr'] as const)[raw.manualComp2OnUnit ?? 0] } : raw.manualComp2OnTime ?? prev[room].manualComp2OnTime,
        }}} return u })
      }
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }, [deviceId])
  useIoT(
    [`devices/${deviceId}/settings/manual-timings`],
    useCallback(({ payload }) => {
      const incoming = payload?.manualSettings ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => { const u = { ...prev }; for (const room of mlhRooms) { const raw = incoming[room]; if (raw) { u[room] = {
          manualFanOnTime: raw.manualFanOnValue !== undefined ? { value: raw.manualFanOnValue, unit: (['sec','min','hr'] as const)[raw.manualFanOnUnit ?? 0] } : raw.manualFanOnTime ?? prev[room].manualFanOnTime,
          manualComp1OnTime: raw.manualComp1OnValue !== undefined ? { value: raw.manualComp1OnValue, unit: (['sec','min','hr'] as const)[raw.manualComp1OnUnit ?? 0] } : raw.manualComp1OnTime ?? prev[room].manualComp1OnTime,
          manualComp2OnTime: raw.manualComp2OnValue !== undefined ? { value: raw.manualComp2OnValue, unit: (['sec','min','hr'] as const)[raw.manualComp2OnUnit ?? 0] } : raw.manualComp2OnTime ?? prev[room].manualComp2OnTime,
        }}} return u })
      }
    }, [])
  )
  const save = async () => {
    const payload: Record<string, any> = {}
    for (const room of mlhRooms) { const s = settings[room]; payload[room] = {
      manualFanOnTime: { value: s.manualFanOnTime.value, unit: s.manualFanOnTime.unit },
      manualComp1OnTime: { value: s.manualComp1OnTime.value, unit: s.manualComp1OnTime.unit },
      manualComp2OnTime: { value: s.manualComp2OnTime.value, unit: s.manualComp2OnTime.unit },
    }}
    await fetch(`${API}/devices/${deviceId}/settings/manual-timings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ manualSettings: payload }) })
  }
 const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const handleSave = async () => { try { setSaving(true); await save(); setSaved(true); setTimeout(() => setSaved(false), 2000) } finally { setSaving(false) } }
  if (!loaded) return <div className="text-center py-8 text-gray-400">Loading...</div>
  const cur = settings[activeRoom]
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Manual Timings</p>
      <TimingRow label="Indoor Fan ON Time:" field={cur.manualFanOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualFanOnTime: { ...p[activeRoom].manualFanOnTime, ...u } } }))} />
      <TimingRow label="Comp1 Cooling ON Time:" field={cur.manualComp1OnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualComp1OnTime: { ...p[activeRoom].manualComp1OnTime, ...u } } }))} />
      <TimingRow label="Comp2 Heating ON Time:" field={cur.manualComp2OnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualComp2OnTime: { ...p[activeRoom].manualComp2OnTime, ...u } } }))} />
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

// MLH500 defrost cycle (defrost units only, e.g. MLH50006260104): per machine 1-3,
// DEFROST runs for the duration after COMP1 has been ON for the "after" time in total.
interface MlhDefrostSettings { enabled: boolean; afterTime: TimingField; durTime: TimingField }
const defaultMlhDefrost: MlhDefrostSettings = { enabled: true, afterTime: { value: 2, unit: 'hr' }, durTime: { value: 5, unit: 'min' } }

function MlhDefrostTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const unitNames: TimeUnit[] = ['sec', 'min', 'hr']
  const unitMap: Record<string, number> = { sec: 0, min: 1, hr: 2 }
  const rooms: MlhRoomType[] = Array.from({ length: DEFROST_MACHINES }, (_, i) => `Room ${i + 1}`)
  const toField = (v: any, u: any, def: TimingField): TimingField => ({
    value: typeof v === 'number' && v > 0 ? v : def.value,
    unit: typeof u === 'number' ? (unitNames[u] ?? def.unit) : (unitNames.includes(u) ? u : def.unit),
  })
  const parse = (raw: any): MlhDefrostSettings => ({
    enabled: raw?.enabled !== false,
    afterTime: toField(raw?.afterValue, raw?.afterUnit, defaultMlhDefrost.afterTime),
    durTime: toField(raw?.durValue, raw?.durUnit, defaultMlhDefrost.durTime),
  })
  const [settings, setSettings] = useState<Record<MlhRoomType, MlhDefrostSettings>>(
    Object.fromEntries(rooms.map(r => [r, { ...defaultMlhDefrost }])) as Record<MlhRoomType, MlhDefrostSettings>)
  // Save stays locked until the device's own values have reached the cloud,
  // so defaults can never overwrite the settings running on site.
  const [fromDevice, setFromDevice] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    fetch(`${API}/devices/${deviceId}/settings/defrost-timings`).then(r => r.json()).then(data => {
      const incoming = data?.data?.defrostSettings
      if (data.success && incoming && Object.keys(incoming).length > 0) {
        setSettings(prev => { const u = { ...prev }; for (const room of rooms) { if (incoming[room]) u[room] = parse(incoming[room]) } return u })
        setFromDevice(true)
      }
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/defrost-timings`],
    useCallback(({ payload }) => {
      // Device sends the SHORT format: {"d":"after,u,dur,u,en;after,u,dur,u,en;after,u,dur,u,en"}
      if (typeof payload?.d !== 'string') return
      const groups = payload.d.split(';')
      let any = false
      setSettings(prev => {
        const u = { ...prev }
        rooms.forEach((room, i) => {
          const g = groups[i]
          if (!g) return
          const v = g.split(',').map(Number)
          if (v.length !== 5 || v.some(n => isNaN(n))) return
          u[room] = parse({ afterValue: v[0], afterUnit: v[1], durValue: v[2], durUnit: v[3], enabled: v[4] !== 0 })
          any = true
        })
        return u
      })
      if (any) setFromDevice(true)
    }, [])
  )

  const handleSave = async () => {
    for (const room of rooms) {
      const s = settings[room]
      if ([s.afterTime, s.durTime].some(f => !f.value || f.value < 1 || f.value > 999)) {
        setError(`${room.replace(/Room/gi, 'Machine')}: values must be 1 to 999`)
        return
      }
    }
    setError('')
    const payload: Record<string, any> = {}
    for (const room of rooms) {
      const s = settings[room]
      payload[room] = {
        afterValue: s.afterTime.value, afterUnit: unitMap[s.afterTime.unit] ?? 2,
        durValue: s.durTime.value, durUnit: unitMap[s.durTime.unit] ?? 1,
        enabled: s.enabled,
      }
    }
    try {
      setSaving(true)
      const res = await fetch(`${API}/devices/${deviceId}/settings/defrost-timings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ defrostSettings: payload }) })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } catch (e: any) {
      setError(e?.message || 'Save failed')
    } finally { setSaving(false) }
  }

  if (!loaded) return <div className="text-center py-8 text-gray-400">Loading...</div>
  const roomNo = parseInt(String(activeRoom).replace(/\D/g, ''), 10)
  if (!(roomNo >= 1 && roomNo <= DEFROST_MACHINES)) {
    return <div className="px-3 sm:px-8 py-6 text-sm text-gray-500">This machine has no defrost.</div>
  }
  const cur = settings[activeRoom] ?? defaultMlhDefrost
  const set = (key: 'afterTime' | 'durTime', val: Partial<TimingField>) =>
    setSettings(p => ({ ...p, [activeRoom]: { ...(p[activeRoom] ?? defaultMlhDefrost), [key]: { ...(p[activeRoom] ?? defaultMlhDefrost)[key], ...val } } }))
  const setEnabled = (val: boolean) => setSettings(p => ({ ...p, [activeRoom]: { ...(p[activeRoom] ?? defaultMlhDefrost), enabled: val } }))
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <p className="text-sm text-gray-500 mb-5">In AUTO mode, COMP1 ON time is added up. When the total reaches "Defrost after", FAN, COMP1 and COMP2 go OFF and DEFROST runs for "Defrost duration". Then the total starts again from 0.</p>
      {!fromDevice && (
        <p className="mb-5 text-sm font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          Waiting for the device to send its defrost settings. Save is locked until then, so the settings on site are not overwritten.
        </p>
      )}
      <div className="space-y-5 max-w-xl">
        <div className="flex items-center gap-3">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Defrost Cycle</p>
          <button type="button" disabled={readOnly} onClick={() => !readOnly && setEnabled(!cur.enabled)}
            className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors ${cur.enabled ? 'bg-emerald-600' : 'bg-gray-300'} ${readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${cur.enabled ? 'translate-x-8' : 'translate-x-1'}`} />
          </button>
          <span className={`text-xs font-semibold ${cur.enabled ? 'text-emerald-700' : 'text-gray-400'}`}>{cur.enabled ? 'Defrost ON' : 'Defrost OFF'}</span>
        </div>
        <div className={cur.enabled ? 'space-y-5' : 'space-y-5 opacity-50'}>
          <TimingRow label="Defrost after:" field={cur.afterTime} readOnly={readOnly} onChange={u => set('afterTime', u)} />
          <TimingRow label="Defrost duration:" field={cur.durTime} readOnly={readOnly} onChange={u => set('durTime', u)} />
        </div>
      </div>
      {error && <p className="pt-4 text-sm font-semibold text-red-600">{error}</p>}
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} disabled={!fromDevice} /></div>}
    </div>
  )
}

// MLH500 compressor cycle time: max ON time, then forced OFF (rest) time, per compressor
function Mlh500CycleTab({ activeRoom, deviceId, readOnly, singleComp }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean; singleComp?: boolean }) {
  const unitNames: TimeUnit[] = ['sec', 'min', 'hr']
  const unitMap: Record<string, number> = { sec: 0, min: 1, hr: 2 }
  const toField = (v: any, u: any, def: TimingField): TimingField => {
    const value = typeof v === 'number' && v > 0 ? v : def.value
    const unit = typeof u === 'number' ? (unitNames[u] ?? def.unit) : (unitNames.includes(u) ? u : def.unit)
    return { value, unit }
  }
  const parse = (raw: any): Mlh500CycleSettings => ({
    comp1Enabled: raw?.comp1Enabled !== false,
    comp2Enabled: raw?.comp2Enabled !== false,
    comp1OnTime: toField(raw?.comp1OnValue, raw?.comp1OnUnit, defaultMlh500Cycle.comp1OnTime),
    comp1OffTime: toField(raw?.comp1OffValue, raw?.comp1OffUnit, defaultMlh500Cycle.comp1OffTime),
    comp2OnTime: toField(raw?.comp2OnValue, raw?.comp2OnUnit, defaultMlh500Cycle.comp2OnTime),
    comp2OffTime: toField(raw?.comp2OffValue, raw?.comp2OffUnit, defaultMlh500Cycle.comp2OffTime),
  })
  const [settings, setSettings] = useState<Record<MlhRoomType, Mlh500CycleSettings>>(Object.fromEntries(mlhRooms.map(r => [r, { ...defaultMlh500Cycle }])) as Record<MlhRoomType, Mlh500CycleSettings>)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    fetch(`${API}/devices/${deviceId}/settings/cycle-timings`).then(r => r.json()).then(data => {
      const incoming = data?.data?.cycleSettings
      if (data.success && incoming) {
        setSettings(prev => { const u = { ...prev }; for (const room of mlhRooms) { if (incoming[room]) u[room] = parse(incoming[room]) } return u })
      }
      setLoaded(true)
    }).catch(() => setLoaded(true))
  }, [deviceId])
  useIoT(
    [`devices/${deviceId}/settings/cycle-timings`],
        useCallback(({ payload }) => {
      // Device sends the SHORT format: {"c":"c1on,u,c1off,u,c2on,u,c2off,u[,c1en,c2en];...;..."}
      // (6 groups, one per machine, empty group = no change)
      if (typeof payload?.c === 'string') {
        const groups = payload.c.split(';')
        setSettings(prev => {
          const u = { ...prev }
          mlhRooms.forEach((room, i) => {
            const g = groups[i]
            if (!g) return
            const v = g.split(',').map(Number)
            if ((v.length !== 8 && v.length !== 10) || v.some(n => isNaN(n))) return
            const old = prev[room]
            u[room] = parse({
              comp1OnValue: v[0], comp1OnUnit: v[1], comp1OffValue: v[2], comp1OffUnit: v[3],
              comp2OnValue: v[4], comp2OnUnit: v[5], comp2OffValue: v[6], comp2OffUnit: v[7],
              comp1Enabled: v.length === 10 ? v[8] === 1 : old.comp1Enabled,
              comp2Enabled: v.length === 10 ? v[9] === 1 : old.comp2Enabled,
            })
          })
          return u
        })
        return
      }
      // Old long format (kept for safety)
      const incoming = payload?.cycleSettings ?? payload
      if (incoming && typeof incoming === 'object' && incoming['Room 1'] !== undefined) {
        setSettings(prev => { const u = { ...prev }; for (const room of mlhRooms) { if (incoming[room]) u[room] = parse(incoming[room]) } return u })
      }
    }, [])
  )
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const handleSave = async () => {
    for (const room of mlhRooms) {
      const s = settings[room]
      if ([s.comp1OnTime, s.comp1OffTime, s.comp2OnTime, s.comp2OffTime].some(f => !f.value || f.value <= 0)) {
        setError(`${room.replace(/Room/gi, 'Machine')}: ON and OFF times must be greater than 0`)
        return
      }
    }
    setError('')
    const payload: Record<string, any> = {}
    for (const room of mlhRooms) {
      const s = settings[room]
      payload[room] = {
        comp1Enabled: s.comp1Enabled, comp2Enabled: s.comp2Enabled,
        comp1OnValue: s.comp1OnTime.value, comp1OnUnit: unitMap[s.comp1OnTime.unit] ?? 2,
        comp1OffValue: s.comp1OffTime.value, comp1OffUnit: unitMap[s.comp1OffTime.unit] ?? 1,
        comp2OnValue: s.comp2OnTime.value, comp2OnUnit: unitMap[s.comp2OnTime.unit] ?? 2,
        comp2OffValue: s.comp2OffTime.value, comp2OffUnit: unitMap[s.comp2OffTime.unit] ?? 1,
      }
    }
    try {
      setSaving(true)
      const res = await fetch(`${API}/devices/${deviceId}/settings/cycle-timings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cycleSettings: payload }) })
      if (!res.ok) throw new Error(`Save failed (${res.status})`)
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } catch (e: any) {
      setError(e?.message || 'Save failed')
    } finally { setSaving(false) }
  }
  if (!loaded) return <div className="text-center py-8 text-gray-400">Loading...</div>
  const cur = settings[activeRoom] ?? defaultMlh500Cycle
  const setEnabled = (key: 'comp1Enabled' | 'comp2Enabled', val: boolean) => setSettings(p => ({ ...p, [activeRoom]: { ...(p[activeRoom] ?? defaultMlh500Cycle), [key]: val } }))
  const Toggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) => (
    <button type="button" disabled={readOnly} onClick={() => !readOnly && onChange(!on)}
      className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors ${on ? 'bg-emerald-600' : 'bg-gray-300'} ${readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${on ? 'translate-x-8' : 'translate-x-1'}`} />
    </button>
  )
  const set = (key: 'comp1OnTime' | 'comp1OffTime' | 'comp2OnTime' | 'comp2OffTime', val: Partial<TimingField>) => setSettings(p => ({ ...p, [activeRoom]: { ...(p[activeRoom] ?? defaultMlh500Cycle), [key]: { ...(p[activeRoom] ?? defaultMlh500Cycle)[key], ...val } } }))
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <p className="text-sm text-gray-500 mb-5">In AUTO mode, if a compressor runs for the full ON time without reaching its setpoint, it is switched OFF for the OFF time to rest, then starts again. Turn the switch OFF to let that compressor run until its setpoint as before.</p>
      <div className={`grid grid-cols-1 ${singleComp ? '' : 'lg:grid-cols-2'} gap-x-12 gap-y-6 items-start`}>
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">{singleComp ? 'Compressor' : 'Comp1 Cooling'}</p>
            <Toggle on={cur.comp1Enabled} onChange={v => setEnabled('comp1Enabled', v)} />
            <span className={`text-xs font-semibold ${cur.comp1Enabled ? 'text-emerald-700' : 'text-gray-400'}`}>{cur.comp1Enabled ? 'Cycle time ON' : 'Cycle time OFF'}</span>
          </div>
          <div className={cur.comp1Enabled ? 'space-y-5' : 'space-y-5 opacity-50'}>
            <TimingRow label="Max ON Time:" field={cur.comp1OnTime} readOnly={readOnly} onChange={u => set('comp1OnTime', u)} />
            <TimingRow label="Rest OFF Time:" field={cur.comp1OffTime} readOnly={readOnly} onChange={u => set('comp1OffTime', u)} />
          </div>
        </div>
        {!singleComp && <div className="space-y-5">
          <div className="flex items-center gap-3">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Comp2 Heating</p>
            <Toggle on={cur.comp2Enabled} onChange={v => setEnabled('comp2Enabled', v)} />
            <span className={`text-xs font-semibold ${cur.comp2Enabled ? 'text-emerald-700' : 'text-gray-400'}`}>{cur.comp2Enabled ? 'Cycle time ON' : 'Cycle time OFF'}</span>
          </div>
          <div className={cur.comp2Enabled ? 'space-y-5' : 'space-y-5 opacity-50'}>
            <TimingRow label="Max ON Time:" field={cur.comp2OnTime} readOnly={readOnly} onChange={u => set('comp2OnTime', u)} />
            <TimingRow label="Rest OFF Time:" field={cur.comp2OffTime} readOnly={readOnly} onChange={u => set('comp2OffTime', u)} />
          </div>
        </div>}
      </div>
      {error && <p className="pt-4 text-sm font-semibold text-red-600">{error}</p>}
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function MlhManualTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const mlhRooms: MlhRoomType[] = ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Room 5', 'Room 6']
  const [settings, setSettings] = useState<Record<MlhRoomType, MlhManualSettings>>(Object.fromEntries(mlhRooms.map(r => [r, { ...defaultMlhManual }])) as Record<MlhRoomType, MlhManualSettings>)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    apiGet<{ manualSettings: Record<string, any> }>(`/devices/${deviceId}/settings/manual-timings`)
      .then(data => {
        if (data?.manualSettings) {
          setSettings(prev => {
            const updated = { ...prev }
            mlhRooms.forEach(room => {
              const raw = data.manualSettings[room]
              if (raw) {
                updated[room] = {
                  manualCompressorOnTime: raw.manualCompressorOnValue !== undefined
                    ? { value: raw.manualCompressorOnValue, unit: (['sec','min','hr'] as const)[raw.manualCompressorOnUnit ?? 0] }
                    : raw.manualCompressorOnTime ?? prev[room].manualCompressorOnTime,
                  manualSovOnTime: raw.manualSovOnValue !== undefined
                    ? { value: raw.manualSovOnValue, unit: (['sec','min','hr'] as const)[raw.manualSovOnUnit ?? 0] }
                    : raw.manualSovOnTime ?? prev[room].manualSovOnTime,
                }
              }
            })
            return updated
          })
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/manual-timings`],
    useCallback(({ payload }) => {
      if (payload['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          mlhRooms.forEach(room => {
            if (payload[room]) {
              updated[room] = {
                ...prev[room],
                manualCompressorOnTime: payload[room].manualCompressorOnValue !== undefined
                  ? { value: payload[room].manualCompressorOnValue, unit: ['sec','min','hr'][payload[room].manualCompressorOnUnit ?? 0] as any }
                  : prev[room].manualCompressorOnTime,
                manualSovOnTime: payload[room].manualSovOnValue !== undefined
                  ? { value: payload[room].manualSovOnValue, unit: ['sec','min','hr'][payload[room].manualSovOnUnit ?? 0] as any }
                  : prev[room].manualSovOnTime,
              }
            }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/manual-timings`, { manualSettings: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }
  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Manual Timings</p>
      <TimingRow label="Manual Compressor ON:" field={cur.manualCompressorOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualCompressorOnTime: { ...p[activeRoom].manualCompressorOnTime, ...u } } }))} />
      <TimingRow label="Manual SOV ON Time:" field={cur.manualSovOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], manualSovOnTime: { ...p[activeRoom].manualSovOnTime, ...u } } }))} />
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function MlhCalibrationTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const mlhRooms: MlhRoomType[] = [...Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`), 'Alarm']
  const [settings, setSettings] = useState<Record<string, { tempOffset: number; humidityOffset: number }>>(
    Object.fromEntries(mlhRooms.map(r => [r, { tempOffset: 0, humidityOffset: 0 }]))
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiGet<{ calibration: Record<string, any> }>(`/devices/${deviceId}/settings/calibration`)
      .then(data => {
        if (data?.calibration) {
          setSettings(prev => {
            const updated = { ...prev }
            Object.entries(data.calibration).forEach(([key, val]: [string, any]) => {
              if (key === 's7') {
                updated['Alarm'] = { tempOffset: val.tempOffset ?? 0, humidityOffset: val.humidityOffset ?? 0 }
              } else if (updated[key]) {
                updated[key] = { tempOffset: val.tempOffset ?? 0, humidityOffset: val.humidityOffset ?? 0 }
              }
            })
            return updated
          })
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/calibration`],
    useCallback(({ payload }) => {
      const incoming = payload?.calibration ?? payload
      if (incoming) {
        setSettings(prev => {
          const updated = { ...prev }
          Object.entries(incoming).forEach(([key, val]: [string, any]) => {
            if (key === 's7') {
              updated['Alarm'] = { tempOffset: val.tempOffset ?? 0, humidityOffset: val.humidityOffset ?? 0 }
            } else if (updated[key]) {
              updated[key] = { tempOffset: val.tempOffset ?? 0, humidityOffset: val.humidityOffset ?? 0 }
            }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom] ?? { tempOffset: 0, humidityOffset: 0 }
  const update = (patch: Partial<{ tempOffset: number; humidityOffset: number }>) =>
    setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], ...patch } }))

  const handleSave = async () => {
    try {
      setSaving(true)
      // Transform for API: "Room 1"→"Room 1", "Alarm"→"s7"
      const apiData: Record<string, any> = {}
      Object.entries(settings).forEach(([key, val]) => {
        if (key === 'Alarm') apiData['s7'] = val
        else apiData[key] = val
      })
      await apiPost(`/devices/${deviceId}/settings/calibration`, { calibration: apiData })
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      <div className="space-y-5">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">{activeRoom === 'Alarm' ? 'Alarm (S7)' : activeRoom.replace('Room', 'Machine')} — Calibration Offsets</p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
          <label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Temp Offset:</label>
          <div className="flex items-center gap-2">
            <input type="number" inputMode="decimal" step={0.1} min={-40} max={60} defaultValue={cur.tempOffset} key={`${activeRoom}-temp-${cur.tempOffset}`} readOnly={readOnly} disabled={readOnly}
              onBlur={e => { const v = parseFloat(e.target.value); update({ tempOffset: isNaN(v) ? 0 : Math.max(-40, Math.min(60, v)) }) }}
              className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#9C27B0] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#9C27B0]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
            <span className="bg-[#9C27B0] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">°C</span>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
          <label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Humidity Offset:</label>
          <div className="flex items-center gap-2">
              <input type="number" inputMode="decimal" step={0.1} min={-100} max={100} defaultValue={cur.humidityOffset} key={`${activeRoom}-humid-${cur.humidityOffset}`} readOnly={readOnly} disabled={readOnly}
              onBlur={e => { const v = parseFloat(e.target.value); update({ humidityOffset: isNaN(v) ? 0 : Math.max(-100, Math.min(100, v)) }) }}
              className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#9C27B0] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#9C27B0]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
            <span className="bg-[#9C27B0] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">%</span>
          </div>
        </div>
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function MlhEnabledRoomsTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const mlhRooms = ['Room 1', 'Room 2', 'Room 3', 'Room 4', 'Room 5', 'Room 6']
  const [enabled, setEnabled] = useState<Record<string, boolean>>(Object.fromEntries(mlhRooms.map(r => [r, true])))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    apiGet<{ enabledRooms: Record<string, boolean> }>(`/devices/${deviceId}/settings/enabled-rooms`)
      .then(data => {
        if (data?.enabledRooms) {
          // Normalize keys: device sends "r1","r2" format, frontend uses "Room 1","Room 2"
          const normalized: Record<string, boolean> = {}
          for (const [key, val] of Object.entries(data.enabledRooms)) {
            if (key.startsWith('r') && !key.startsWith('Room')) {
              const num = key.replace('r', '')
              normalized[`Room ${num}`] = val
            } else {
              normalized[key] = val
            }
          }
          setEnabled(prev => ({ ...prev, ...normalized }))
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/enabled-rooms`],
    useCallback(({ payload }) => {
      if (payload.r1 !== undefined) {
        setEnabled({
          'Room 1': payload.r1 ?? true,
          'Room 2': payload.r2 ?? true,
          'Room 3': payload.r3 ?? true,
          'Room 4': payload.r4 ?? true,
          'Room 5': payload.r5 ?? true,
          'Room 6': payload.r6 ?? true,
        })
      }
    }, [])
  )

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/enabled-rooms`, { enabledRooms: enabled }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-5">Enable / Disable Machines</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-2xl">
        {mlhRooms.map(room => (
          <div key={room} className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3 border border-gray-200">
            <span className="text-gray-700 font-medium text-sm">{room.replace(/Room/gi, 'Machine')}</span>
            <button onClick={() => !readOnly && setEnabled(p => ({ ...p, [room]: !p[room] }))} disabled={readOnly}
              className={`relative w-12 h-7 rounded-full transition-colors focus:outline-none ${readOnly ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'} ${enabled[room] ? 'bg-emerald-600' : 'bg-gray-300'}`}>
              <span className={`absolute top-0.5 left-0.5 bg-white w-6 h-6 rounded-full transition-transform shadow-sm ${enabled[room] ? 'translate-x-5' : 'translate-x-0'}`} />
            </button>
          </div>
        ))}
      </div>
      {/* <p className="text-xs text-gray-400 mt-4">Changes sync to the physical display and ESP32 controller.</p> */}
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// CSM SETTINGS TABS
// ═══════════════════════════════════════════════════════════════════════════════

function CsmTimingsTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const [settings, setSettings] = useState<CsmTimingsSettings>({ ...defaultCsmTimings })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    apiGet<{ settings: any }>(`/devices/${deviceId}/settings/timings`)
      .then(data => { if (data?.settings && typeof data.settings === 'object') setSettings(prev => ({ ...prev, ...data.settings })) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      try {
        const incoming = payload?.settings ?? payload
        if (incoming && typeof incoming === 'object' && incoming.tempSetpoint1 !== undefined) {
          setSettings(prev => ({ ...prev, ...incoming }))
        }
      } catch (_e) { /* ignore bad payloads */ }
    }, [])
  )

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/timings`, { settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-5">
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Setpoints</p>
          <SetpointRow label="Temp Setpoint 1:" value={settings.tempSetpoint1} unit="°C" step={0.1} min={-40} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, tempSetpoint1: parseFloat(v) || 0 }))} />
          <SetpointRow label="Temp Setpoint 2:" value={settings.tempSetpoint2} unit="°C" step={0.1} min={-40} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, tempSetpoint2: parseFloat(v) || 0 }))} />
        </div>
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Hysteresis</p>
          <SetpointRow label="Hyst 1:" value={settings.hyst1} unit="°C" step={0.1} min={0} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, hyst1: parseFloat(v) || 0 }))} />
          <SetpointRow label="Hyst 2:" value={settings.hyst2} unit="°C" step={0.1} min={0} max={60} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, hyst2: parseFloat(v) || 0 }))} />
        </div>
      </div>
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function CsmManualTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const [settings, setSettings] = useState<CsmManualSettings>({ ...defaultCsmManual })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    apiGet<{ manualSettings: any }>(`/devices/${deviceId}/settings/manual-timings`)
      .then(data => {
        try { if (data?.manualSettings && typeof data.manualSettings === 'object' && data.manualSettings.unit1CompOnTime) setSettings(prev => ({ ...prev, ...data.manualSettings })) }
        catch (_e) { /* ignore parse errors */ }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/manual-timings`],
    useCallback(({ payload }) => {
      try {
        const incoming = payload?.manualSettings ?? payload
        if (incoming && typeof incoming === 'object' && incoming.unit1CompOnTime !== undefined) {
          setSettings(prev => ({ ...prev, ...incoming }))
        }
      } catch (_e) { /* ignore bad payloads */ }
    }, [])
  )

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/manual-timings`, { manualSettings: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Unit 1</p>
      <TimingRow label="Unit 1 Comp ON:" field={settings.unit1CompOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, unit1CompOnTime: { ...p.unit1CompOnTime, ...u } }))} />
      <TimingRow label="Unit 1 Indoor Fan:" field={settings.unit1ExhaustOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, unit1ExhaustOnTime: { ...p.unit1ExhaustOnTime, ...u } }))} />
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest pt-3">Unit 2</p>
      <TimingRow label="Unit 2 Comp ON:" field={settings.unit2CompOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, unit2CompOnTime: { ...p.unit2CompOnTime, ...u } }))} />
      <TimingRow label="Unit 2 Indoor Fan:" field={settings.unit2ExhaustOnTime} wide readOnly={readOnly} onChange={u => setSettings(p => ({ ...p, unit2ExhaustOnTime: { ...p.unit2ExhaustOnTime, ...u } }))} />
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function CsmUnitTimeTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const [settings, setSettings] = useState<CsmUnitTimeSettings>({ ...defaultCsmUnitTime })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    apiGet<{ settings: any }>(`/devices/${deviceId}/settings/timings`)
      .then(data => {
        try {
          const s = data?.settings
          if (s && typeof s === 'object') {
            setSettings({
              compDelayValue: s.compDelayValue ?? s.unitTimeValue ?? 4,
              compDelayUnit: s.compDelayUnit ?? s.unitTimeUnit ?? 'hr',
              cycleTimeValue: s.cycleTimeValue ?? 4,
              cycleTimeUnit: s.cycleTimeUnit ?? 'hr',
            })
          }
        } catch (_e) { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      try {
        const s = payload?.settings ?? payload
        if (s && typeof s === 'object' && (s.compDelayValue !== undefined || s.cycleTimeValue !== undefined)) {
          setSettings(prev => ({
            compDelayValue: s.compDelayValue ?? prev.compDelayValue,
            compDelayUnit: s.compDelayUnit ?? prev.compDelayUnit,
            cycleTimeValue: s.cycleTimeValue ?? prev.cycleTimeValue,
            cycleTimeUnit: s.cycleTimeUnit ?? prev.cycleTimeUnit,
          }))
        }
      } catch (_e) { /* ignore bad payloads */ }
    }, [])
  )

  const handleSave = async () => {
    try {
      setSaving(true)
      const existing = await apiGet<{ settings: any }>(`/devices/${deviceId}/settings/timings`).catch(() => ({ settings: {} }))
      const merged = {
        ...((existing as any)?.settings || {}),
        compDelayValue: settings.compDelayValue,
        compDelayUnit: settings.compDelayUnit,
        cycleTimeValue: settings.cycleTimeValue,
        cycleTimeUnit: settings.cycleTimeUnit,
      }
      await apiPost(`/devices/${deviceId}/settings/timings`, { settings: merged })
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Timing Selection</p>
      <TimingRow label="Comp Delay Time:" field={{ value: settings.compDelayValue, unit: settings.compDelayUnit }} wide readOnly={readOnly}
        onChange={u => setSettings(p => ({ ...p, ...(u.value !== undefined ? { compDelayValue: u.value } : {}), ...(u.unit !== undefined ? { compDelayUnit: u.unit } : {}) }))} />
      <TimingRow label="Cycle Time:" field={{ value: settings.cycleTimeValue, unit: settings.cycleTimeUnit }} wide readOnly={readOnly}
        onChange={u => setSettings(p => ({ ...p, ...(u.value !== undefined ? { cycleTimeValue: u.value } : {}), ...(u.unit !== undefined ? { cycleTimeUnit: u.unit } : {}) }))} />
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function CsmCalibrationTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const [settings, setSettings] = useState<CsmCalibrationSettings>({ ...defaultCsmCalibration })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    apiGet<{ settings: any }>(`/devices/${deviceId}/settings/timings`)
      .then(data => {
        try {
          if (data?.settings && typeof data.settings === 'object' && data.settings.tempOffset !== undefined) {
            setSettings({ tempOffset: data.settings.tempOffset, humidityOffset: data.settings.humidityOffset ?? 0 })
          }
        } catch (_e) { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/timings`],
    useCallback(({ payload }) => {
      try {
        const s = payload?.settings ?? payload
        if (s && typeof s === 'object' && (s.tempOffset !== undefined || s.humidityOffset !== undefined)) {
          setSettings(prev => ({
            tempOffset: s.tempOffset ?? prev.tempOffset,
            humidityOffset: s.humidityOffset ?? prev.humidityOffset,
          }))
        }
      } catch (_e) { /* ignore bad payloads */ }
    }, [])
  )

  const handleSave = async () => {
    try {
      setSaving(true)
      const existing = await apiGet<{ settings: any }>(`/devices/${deviceId}/settings/timings`).catch(() => ({ settings: {} }))
      const merged = { ...((existing as any)?.settings || {}), tempOffset: settings.tempOffset, humidityOffset: settings.humidityOffset }
      await apiPost(`/devices/${deviceId}/settings/timings`, { settings: merged })
      setSaved(true); setTimeout(() => setSaved(false), 2000)
    } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>
  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6 space-y-5">
      <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Sensor Calibration Offsets</p>
      <SetpointRow label="Temp Offset:" value={settings.tempOffset} unit="°C" step={0.1} min={-50} max={50} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, tempOffset: parseFloat(v) || 0 }))} />
      <SetpointRow label="Humidity Offset:" value={settings.humidityOffset} unit="%" step={0.1} min={-50} max={50} readOnly={readOnly} onChange={v => setSettings(p => ({ ...p, humidityOffset: parseFloat(v) || 0 }))} />
      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function CsmLimitsTab({ deviceId, readOnly }: { deviceId: string; readOnly?: boolean }) {
  const [settings, setSettings] = useState<CsmLimitsSettings>({ ...defaultCsmLimits })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newEmail, setNewEmail] = useState('')
  const [newPhone, setNewPhone] = useState('')

  useEffect(() => {
    apiGet<{ limits: any }>(`/devices/${deviceId}/settings/email-hooter-limits`)
      .then(data => {
        try { if (data?.limits && typeof data.limits === 'object' && !data.limits['Room 1']) setSettings(prev => ({ ...prev, ...data.limits })) }
        catch (_e) { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/email-hooter-limits`],
    useCallback(({ payload }) => {
      try {
        const incoming = payload?.limits ?? payload
        if (incoming && typeof incoming === 'object' && (incoming.recipientEmails !== undefined || incoming.phones !== undefined)) {
          setSettings(prev => ({ ...prev, ...incoming }))
        }
      } catch (_e) { /* ignore bad payloads */ }
    }, [])
  )

  const update = (patch: Partial<CsmLimitsSettings>) => setSettings(p => ({ ...p, ...patch }))

  const addEmail = () => {
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return
    if (settings.recipientEmails.includes(trimmed)) return
    update({ recipientEmails: [...settings.recipientEmails, trimmed] })
    setNewEmail('')
  }
  const removeEmail = (email: string) => update({ recipientEmails: settings.recipientEmails.filter(e => e !== email) })

  const addPhone = () => {
    const trimmed = newPhone.trim()
    if (!trimmed || trimmed.length < 7) return
    if (settings.phones.includes(trimmed)) return
    update({ phones: [...settings.phones, trimmed] })
    setNewPhone('')
  }
  const removePhone = (phone: string) => update({ phones: settings.phones.filter(p => p !== phone) })

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/email-hooter-limits`, { limits: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>

  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-6">
        {/* ── Left: Email & SMS Settings ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Email Settings</p>
          <div className="space-y-2">
            <label className="text-gray-700 text-sm sm:text-base font-medium">Recipient Emails:</label>
            <div className="flex gap-2">
              <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} readOnly={readOnly} disabled={readOnly} placeholder="user@example.com"
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addEmail())}
                className={`flex-1 text-sm font-semibold text-gray-800 border-2 border-[#7C3AED] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
              {!readOnly && <button onClick={addEmail} className="px-4 py-2.5 bg-[#7C3AED] text-white text-sm font-bold rounded-xl hover:bg-[#6D28D9] transition-colors">+ Add</button>}
            </div>
            {settings.recipientEmails.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {settings.recipientEmails.map(email => (
                  <span key={email} className="inline-flex items-center gap-1.5 bg-[#7C3AED]/10 text-[#7C3AED] text-sm font-semibold px-3 py-1.5 rounded-full">
                    {email}
                    {!readOnly && <button onClick={() => removeEmail(email)} className="text-[#7C3AED] hover:text-red-500 font-bold text-xs leading-none">✕</button>}
                  </span>
                ))}
              </div>
            )}
          </div>
          <TimingRow label="Email Cooldown:" field={settings.emailCooldown} readOnly={readOnly}
            onChange={u => update({ emailCooldown: { ...settings.emailCooldown, ...u } })} />

          <div className="border-t border-gray-200 pt-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">SMS Settings</p>
            <div className="space-y-2">
              <label className="text-gray-700 text-sm sm:text-base font-medium">Phone Recipients:</label>
              <div className="flex gap-2">
                <input type="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)} readOnly={readOnly} disabled={readOnly} placeholder="+91XXXXXXXXXX"
                  onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addPhone())}
                  className={`flex-1 text-sm font-semibold text-gray-800 border-2 border-[#7C3AED] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
                {!readOnly && <button onClick={addPhone} className="px-4 py-2.5 bg-[#7C3AED] text-white text-sm font-bold rounded-xl hover:bg-[#6D28D9] transition-colors">+ Add</button>}
              </div>
              {settings.phones.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {settings.phones.map(phone => (
                    <span key={phone} className="inline-flex items-center gap-1.5 bg-[#7C3AED]/10 text-[#7C3AED] text-sm font-semibold px-3 py-1.5 rounded-full">
                      {phone}
                      {!readOnly && <button onClick={() => removePhone(phone)} className="text-[#7C3AED] hover:text-red-500 font-bold text-xs leading-none">✕</button>}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-4">
              <TimingRow label="SMS Cooldown:" field={settings.smsCooldown} readOnly={readOnly}
                onChange={u => update({ smsCooldown: { ...settings.smsCooldown, ...u } })} />
            </div>
          </div>
        </div>

        {/* ── Right: Temp & Humidity Limits ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Temperature Limits</p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"><label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Temp High Limit:</label><div className="flex items-center gap-2"><input type="number" step={0.5} min={-40} max={60} defaultValue={settings.tempHigh} key={settings.tempHigh} readOnly={readOnly} disabled={readOnly} onBlur={e => { const v = parseFloat(e.target.value); update({ tempHigh: isNaN(v) ? 0 : Math.max(-40, Math.min(60, v)) }) }} className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#7C3AED] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} /><span className="bg-[#7C3AED] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">°C</span></div></div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"><label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Temp Low Limit:</label><div className="flex items-center gap-2"><input type="number" step={0.5} min={-40} max={60} defaultValue={settings.tempLow} key={settings.tempLow} readOnly={readOnly} disabled={readOnly} onBlur={e => { const v = parseFloat(e.target.value); update({ tempLow: isNaN(v) ? 0 : Math.max(-40, Math.min(60, v)) }) }} className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#7C3AED] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#7C3AED]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} /><span className="bg-[#7C3AED] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">°C</span></div></div>

          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest pt-3">Humidity Limits</p>
          <SetpointRow label="Humidity High Limit:" value={settings.humidHigh} unit="%" step={1} min={0} max={100} readOnly={readOnly} onChange={v => update({ humidHigh: parseFloat(v) || 0 })} />
          <SetpointRow label="Humidity Low Limit:" value={settings.humidLow} unit="%" step={1} min={0} max={100} readOnly={readOnly} onChange={v => update({ humidLow: parseFloat(v) || 0 })} />
        </div>
      </div>

      {/* ── Bottom: Hooter Settings ── */}
      <div className="mt-8 pt-6 border-t border-gray-200">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-5">Hooter Settings</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-5 max-w-3xl">
          <TimingRow label="Hooter ON Time:" field={settings.hooterOnTime} readOnly={readOnly}
            onChange={u => update({ hooterOnTime: { ...settings.hooterOnTime, ...u } })} />
          <TimingRow label="Hooter Cooldown:" field={settings.hooterCooldown} readOnly={readOnly}
            onChange={u => update({ hooterCooldown: { ...settings.hooterCooldown, ...u } })} />
        </div>
      </div>

      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// EMS EMAIL & HOOTER LIMITS TAB
// ═══════════════════════════════════════════════════════════════════════════════

interface EmailHooterLimits {
  // senderEmail: string
  recipientEmails: string[]
  emailCooldown: TimingField
  c2h4High: number
  c2h4Low: number
  co2High: number
  co2Low: number
  hooterOnTime: TimingField
  hooterCooldown: TimingField
}

const defaultEmailHooterLimits: EmailHooterLimits = {
  // senderEmail: '',
  recipientEmails: [],
  emailCooldown: { value: 30, unit: 'min' },
  c2h4High: 5.0,
  c2h4Low: 0.5,
  co2High: 2000,
  co2Low: 500,
  hooterOnTime: { value: 30, unit: 'sec' },
  hooterCooldown: { value: 5, unit: 'min' },
}

// ── MLH Limits (Temp/Humidity instead of C2H4/CO2) ──────────────────────────
function MlhLimitsTab({ activeRoom, deviceId, readOnly }: { activeRoom: MlhRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const mlhRooms: MlhRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [settings, setSettings] = useState<Record<string, any>>(
    Object.fromEntries(mlhRooms.map(r => [r, {
      recipientEmails: [] as string[], emailCooldown: { value: 30, unit: 'min' },
      tempHigh: 30, tempLow: -5, humidHigh: 90, humidLow: 30,
      hooterOnTime: { value: 30, unit: 'sec' }, hooterCooldown: { value: 5, unit: 'min' },
    }]))
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newEmail, setNewEmail] = useState('')

  useEffect(() => {
    apiGet<{ limits: Record<string, any> }>(`/devices/${deviceId}/settings/email-hooter-limits`)
      .then(data => { if (data?.limits) setSettings(prev => ({ ...prev, ...Object.fromEntries(Object.entries(data.limits).map(([k, v]: [string, any]) => [k, { ...prev[k], ...v }])) })) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  useIoT(
    [`devices/${deviceId}/settings/email-hooter-limits`],
    useCallback(({ payload }) => {
      const incoming = payload?.limits ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          mlhRooms.forEach(room => {
            if (incoming[room]) updated[room] = { ...prev[room], ...incoming[room] }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom] ?? {}
  const update = (patch: Record<string, any>) => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], ...patch } }))

  const addEmail = () => {
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return
    if ((cur.recipientEmails || []).includes(trimmed)) return
    update({ recipientEmails: [...(cur.recipientEmails || []), trimmed] })
    setNewEmail('')
  }
  const removeEmail = (email: string) => update({ recipientEmails: (cur.recipientEmails || []).filter((e: string) => e !== email) })

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/email-hooter-limits`, { limits: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>

  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-6">
        {/* ── Left: Email Settings ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Email Settings</p>

          <div className="space-y-2">
            <label className="text-gray-700 text-sm sm:text-base font-medium">Recipient Emails:</label>
            <div className="flex gap-2">
              <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} readOnly={readOnly} disabled={readOnly} placeholder="user@example.com"
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addEmail())}
                className={`flex-1 text-sm font-semibold text-gray-800 border-2 border-emerald-600 rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-emerald-500/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
              {!readOnly && (
                <button onClick={addEmail} className="px-4 py-2.5 bg-emerald-600 text-white text-sm font-bold rounded-xl hover:bg-emerald-700 transition-colors">+ Add</button>
              )}
            </div>
            {(cur.recipientEmails || []).length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {(cur.recipientEmails || []).map((email: string) => (
                  <span key={email} className="inline-flex items-center gap-1.5 bg-emerald-600/10 text-emerald-700 text-sm font-semibold px-3 py-1.5 rounded-full">
                    {email}
                    {!readOnly && (
                      <button onClick={() => removeEmail(email)} className="text-emerald-700 hover:text-red-500 font-bold text-xs leading-none">✕</button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <TimingRow label="Email Cooldown:" field={cur.emailCooldown || { value: 30, unit: 'min' }} readOnly={readOnly}
            onChange={u => update({ emailCooldown: { ...(cur.emailCooldown || { value: 30, unit: 'min' }), ...u } })} />

          <div className="border-t border-gray-200 pt-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">Cloud Data Timing</p>
            <TimingRow label="Send Interval:" field={cur.cloudDataTiming || { value: 60, unit: 'sec' }} readOnly={readOnly}
              onChange={u => update({ cloudDataTiming: { ...(cur.cloudDataTiming || { value: 60, unit: 'sec' }), ...u } })} />
          </div>

          <div className="border-t border-gray-200 pt-5">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-4">Hooter Settings</p>
            <div className="space-y-5">
              <TimingRow label="Hooter ON Time:" field={cur.hooterOnTime || { value: 30, unit: 'sec' }} readOnly={readOnly}
                onChange={u => update({ hooterOnTime: { ...(cur.hooterOnTime || { value: 30, unit: 'sec' }), ...u } })} />
              <TimingRow label="Hooter Cooldown:" field={cur.hooterCooldown || { value: 5, unit: 'min' }} readOnly={readOnly}
                onChange={u => update({ hooterCooldown: { ...(cur.hooterCooldown || { value: 5, unit: 'min' }), ...u } })} />
            </div>
          </div>
        </div>

        {/* ── Right: Temp & Humidity Limits ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Temperature Limits</p>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"><label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Temp High Limit:</label><div className="flex items-center gap-2"><input type="number" step={0.5} min={-50} max={100} defaultValue={cur.tempHigh ?? 30} key={cur.tempHigh} readOnly={readOnly} disabled={readOnly} onBlur={e => { const v = parseFloat(e.target.value); update({ tempHigh: isNaN(v) ? 0 : Math.max(-50, Math.min(100, v)) }) }} className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} /><span className="bg-[#2B8DB8] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">°C</span></div></div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"><label className="text-gray-700 text-sm sm:text-base font-medium sm:w-48 sm:shrink-0">Temp Low Limit:</label><div className="flex items-center gap-2"><input type="number" step={0.5} min={-50} max={100} defaultValue={cur.tempLow ?? -5} key={cur.tempLow} readOnly={readOnly} disabled={readOnly} onBlur={e => { const v = parseFloat(e.target.value); update({ tempLow: isNaN(v) ? 0 : Math.max(-50, Math.min(100, v)) }) }} className={`w-28 text-center text-lg font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} /><span className="bg-[#2B8DB8] text-white text-sm font-bold px-4 py-2.5 rounded-xl min-w-[52px] text-center">°C</span></div></div>

          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest pt-3">Humidity Limits</p>
          <SetpointRow label="Humidity High Limit:" value={cur.humidHigh ?? 90} unit="%" step={1} min={0} max={100} readOnly={readOnly} onChange={v => update({ humidHigh: parseFloat(v) || 0 })} />
          <SetpointRow label="Humidity Low Limit:" value={cur.humidLow ?? 30} unit="%" step={1} min={0} max={100} readOnly={readOnly} onChange={v => update({ humidLow: parseFloat(v) || 0 })} />
        </div>
      </div>

      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

function EmsLimitsTab({ activeRoom, deviceId, readOnly }: { activeRoom: EmsRoomType; deviceId: string; readOnly?: boolean }) {
  const roomCount = getDeviceType(deviceId).rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [settings, setSettings] = useState<Record<EmsRoomType, EmailHooterLimits>>(
    Object.fromEntries(emsRooms.map(r => [r, { ...defaultEmailHooterLimits, recipientEmails: [] }])) as Record<EmsRoomType, EmailHooterLimits>
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newEmail, setNewEmail] = useState('')

  useEffect(() => {
    apiGet<{ limits: Record<EmsRoomType, EmailHooterLimits> }>(`/devices/${deviceId}/settings/email-hooter-limits`)
      .then(data => { if (data?.limits) setSettings(prev => ({ ...prev, ...Object.fromEntries(Object.entries(data.limits).map(([k, v]) => [k, { ...defaultEmailHooterLimits, ...v }])) })) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [deviceId])

  // Live updates from device via IoT WebSocket
  useIoT(
    [`devices/${deviceId}/settings/email-hooter-limits`],
    useCallback(({ payload }) => {
      // Firmware publishes { "limits": { "Room 1": {...} } }
      const incoming = payload?.limits ?? payload
      if (incoming && incoming['Room 1'] !== undefined) {
        setSettings(prev => {
          const updated = { ...prev }
          emsRooms.forEach(room => {
            if (incoming[room]) updated[room] = { ...defaultEmailHooterLimits, ...prev[room], ...incoming[room] }
          })
          return updated
        })
      }
    }, [])
  )

  const cur = settings[activeRoom]
  const update = (patch: Partial<EmailHooterLimits>) => setSettings(p => ({ ...p, [activeRoom]: { ...p[activeRoom], ...patch } }))

  const addEmail = () => {
    const trimmed = newEmail.trim().toLowerCase()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return
    if (cur.recipientEmails.includes(trimmed)) return
    update({ recipientEmails: [...cur.recipientEmails, trimmed] })
    setNewEmail('')
  }
  const removeEmail = (email: string) => update({ recipientEmails: cur.recipientEmails.filter(e => e !== email) })

  const handleSave = async () => {
    try { setSaving(true); await apiPost(`/devices/${deviceId}/settings/email-hooter-limits`, { limits: settings }); setSaved(true); setTimeout(() => setSaved(false), 2000) }
    catch (_e) { setError('Failed to save.') } finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center gap-3 py-12 text-gray-500"><SpinnerIcon /> Loading…</div>

  return (
    <div className="px-3 sm:px-8 py-4 sm:py-6">
      {error && <div className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-6">
        {/* ── Left: Email Settings ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">Email Settings</p>

          {/* Recipient Emails */}
          <div className="space-y-2">
            <label className="text-gray-700 text-sm sm:text-base font-medium">Recipient Emails:</label>
            <div className="flex gap-2">
              <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)} readOnly={readOnly} disabled={readOnly} placeholder="user@example.com"
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addEmail())}
                className={`flex-1 text-sm font-semibold text-gray-800 border-2 border-[#2B8DB8] rounded-xl py-2.5 px-3 focus:outline-none focus:ring-2 focus:ring-[#2B8DB8]/40 bg-gray-50 ${readOnly ? 'opacity-70 cursor-not-allowed' : ''}`} />
              {!readOnly && (
                <button onClick={addEmail} className="px-4 py-2.5 bg-[#2B8DB8] text-white text-sm font-bold rounded-xl hover:bg-[#247a9e] transition-colors">+ Add</button>
              )}
            </div>
            {cur.recipientEmails.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {cur.recipientEmails.map(email => (
                  <span key={email} className="inline-flex items-center gap-1.5 bg-[#2B8DB8]/10 text-[#2B8DB8] text-sm font-semibold px-3 py-1.5 rounded-full">
                    {email}
                    {!readOnly && (
                      <button onClick={() => removeEmail(email)} className="text-[#2B8DB8] hover:text-red-500 font-bold text-xs leading-none">✕</button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Email Cooldown */}
          <TimingRow label="Email Cooldown:" field={cur.emailCooldown} readOnly={readOnly}
            onChange={u => update({ emailCooldown: { ...cur.emailCooldown, ...u } })} />
        </div>

        {/* ── Right: C₂H₄ & CO₂ Limits ── */}
        <div className="space-y-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest">C₂H₄ Limits</p>
          <SetpointRow label="C₂H₄ High Limit:" value={cur.c2h4High ?? 5} unit="ppm" step={0.1} min={0} max={50} readOnly={readOnly} onChange={v => update({ c2h4High: parseFloat(parseFloat(v).toFixed(1)) || 0 })} />
          <SetpointRow label="C₂H₄ Low Limit:" value={cur.c2h4Low ?? 0.5} unit="ppm" step={0.1} min={0} max={50} readOnly={readOnly} onChange={v => update({ c2h4Low: parseFloat(parseFloat(v).toFixed(1)) || 0 })} />

          <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest pt-3">CO₂ Limits</p>
          <SetpointRow label="CO₂ High Limit:" value={cur.co2High ?? 2000} unit="ppm" step={100} min={0} max={50000} readOnly={readOnly} onChange={v => update({ co2High: parseFloat(v) || 0 })} />
          <SetpointRow label="CO₂ Low Limit:" value={cur.co2Low ?? 500} unit="ppm" step={100} min={0} max={50000} readOnly={readOnly} onChange={v => update({ co2Low: parseFloat(v) || 0 })} />
        </div>
      </div>

      {/* ── Bottom: Hooter Settings ── */}
      <div className="mt-8 pt-6 border-t border-gray-200">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-5">Hooter Settings</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-5 max-w-3xl">
          <TimingRow label="Hooter ON Time:" field={cur.hooterOnTime} readOnly={readOnly}
            onChange={u => update({ hooterOnTime: { ...cur.hooterOnTime, ...u } })} />
          <TimingRow label="Hooter Cooldown:" field={cur.hooterCooldown} readOnly={readOnly}
            onChange={u => update({ hooterCooldown: { ...cur.hooterCooldown, ...u } })} />
        </div>
      </div>

      {!readOnly && <div className="pt-6"><SaveButton saving={saving} saved={saved} onClick={handleSave} /></div>}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════════
export default function SettingsPage() {
  const params = useParams()
  const deviceId = params?.deviceId as string

  const deviceType = getDeviceType(deviceId)
  const isMlh500 = deviceType.prefix === 'mlh500'
  const isMlh = deviceType.prefix === 'mlh' || isMlh500
  const isCsm = deviceType.prefix === 'csm'
  const isDefrost = isMlh500 && isDefrostUnit(deviceId)                // e.g. MLH50006260104
  const isMlh250Cycle = !isMlh500 && isMlh && hasMlh250Cycle(deviceId)  // e.g. MLH06260101

  // Tab state — EMS, MLH or CSM
  const [activeEmsTab, setActiveEmsTab] = useState<EmsTabType>('timings')
  const [activeMlhTab, setActiveMlhTab] = useState<MlhTabType>('timings')
  const [activeCsmTab, setActiveCsmTab] = useState<CsmTabType>('timings')

  // Room state — dynamic based on device ID
  const roomCount = deviceType.rooms
  const emsRooms: EmsRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const mlhRooms: MlhRoomType[] = Array.from({ length: roomCount }, (_, i) => `Room ${i + 1}`)
  const [activeEmsRoom, setActiveEmsRoom] = useState<EmsRoomType>('Room 1')
  const [activeMlhRoom, setActiveMlhRoom] = useState<MlhRoomType>('Room 1')

  const [readOnly, setReadOnly] = useState(false)
  const [showAddSupervisor, setShowAddSupervisor] = useState(false)
  const [showSupervisorModal, setShowSupervisorModal] = useState(false)
  const [enabledRooms, setEnabledRooms] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setReadOnly(isSupervisor())
    setShowAddSupervisor(isSubAdmin())
    // Fetch enabled rooms for MLH
    if (isMlh && deviceId) {
      fetch(`${API_BASE}/devices/${deviceId}/settings/enabled-rooms`)
        .then(r => r.json())
        .then(data => { if (data.success && data.data?.enabledRooms) setEnabledRooms(data.data.enabledRooms) })
        .catch(() => {})
    }
  }, [isMlh, deviceId])

  // Tab definitions
  const emsTabs: { key: EmsTabType; label: string; short: string }[] = [
    { key: 'timings', label: 'Timings & Setpoint', short: 'Timings' },
    { key: 'manual', label: 'Manual Timings', short: 'Manual' },
    { key: 'pump', label: 'Pump Settings', short: 'Pump' },
    { key: 'recipes', label: 'Recipes', short: 'Recipes' },
    { key: 'limits', label: 'Email & Hooter Limits', short: 'Limits' },
  ]
  const mlhTabs: { key: MlhTabType; label: string; short: string }[] = [
    { key: 'timings', label: 'Setpoint & Timings', short: 'Setpoints' },
    { key: 'manual', label: 'Manual Settings', short: 'Manual' },
    ...((isMlh500 && !isDefrost) || isMlh250Cycle ? [{ key: 'cycle' as MlhTabType, label: 'Cycle Time', short: 'Cycle' }] : []),
    ...(isDefrost ? [{ key: 'defrost' as MlhTabType, label: 'Defrost Cycle', short: 'Defrost' }] : []),
    { key: 'calibration', label: 'Calibration', short: 'Calibrate' },
    { key: 'enabled-rooms', label: 'Enable Machines', short: 'Machines' },
    { key: 'limits', label: 'Email & Hooter Limits', short: 'Limits' },
  ]
  const csmTabs: { key: CsmTabType; label: string; short: string }[] = [
    { key: 'timings', label: 'Setpoint & Timings', short: 'Setpoints' },
    { key: 'manual', label: 'Manual Settings', short: 'Manual' },
    { key: 'unit-time', label: 'Timing Selection', short: 'Timing' },
    { key: 'calibration', label: 'Calibration', short: 'Calibrate' },
    { key: 'limits', label: 'Email SMS & Hooter', short: 'Limits' },
  ]

  const activeTabs = isCsm ? csmTabs : isMlh ? mlhTabs : emsTabs
  const activeTabKey = isCsm ? activeCsmTab : isMlh ? activeMlhTab : activeEmsTab
  const setActiveTab = isCsm ? (k: any) => setActiveCsmTab(k) : isMlh ? (k: any) => setActiveMlhTab(k) : (k: any) => setActiveEmsTab(k)
  const activeRooms = isCsm ? [] : (isMlh ? mlhRooms : emsRooms).filter(room => {
    if (!isMlh || Object.keys(enabledRooms).length === 0) return true
    return enabledRooms[room] !== false && enabledRooms[`r${room.replace(/\D/g, '')}`] !== false
})
  const activeRoom = isMlh ? activeMlhRoom : activeEmsRoom
    const setActiveRoom = isMlh ? (r: any) => setActiveMlhRoom(r) : (r: any) => setActiveEmsRoom(r)
  const showRoomTabs = isCsm ? false : isMlh ? (activeMlhTab !== 'enabled-rooms' && activeMlhTab !== 'limits') : activeEmsTab !== 'recipes'
  const showAlarmTab = isMlh && activeMlhTab === 'calibration'

  return (
    <div className="max-w-7xl mx-auto">
      <div className="mb-6 sm:mb-8 flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Settings</h2>
          <p className="text-gray-600">
            Configure settings for{' '}
            <span className="font-semibold font-mono">{deviceId}</span>
            {' — '}
            <span className="font-semibold" style={{ color: deviceType.color }}>{deviceType.label}</span>
          </p>
        </div>
        {showAddSupervisor && (
          <button onClick={() => setShowSupervisorModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-[#5A7C8C] text-white rounded-xl text-sm font-medium hover:bg-[#4a6c7c] transition-colors shadow-sm">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" /></svg>
            Add Supervisor
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-md overflow-hidden">
        {/* Tab bar */}
        <div className="flex items-center px-2 sm:px-4 py-3" style={{ backgroundColor: isCsm ? '#7C3AED' : isMlh ? '#2D7D46' : '#2B8DB8' }}>
          <div className="relative flex bg-white/20 rounded-full p-1 w-full">
            <div className="absolute top-1 bottom-1 rounded-full bg-white shadow-md transition-all duration-300"
              style={{ width: `calc((100% - 8px) / ${activeTabs.length})`, transform: `translateX(calc(${activeTabs.findIndex(t => t.key === activeTabKey)} * 100%))` }} />
            {activeTabs.map(tab => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`relative z-10 flex-1 py-2 sm:py-2.5 text-[10px] sm:text-sm font-semibold transition-colors duration-300 flex items-center justify-center rounded-full px-1 sm:px-3 leading-tight text-center ${activeTabKey === tab.key ? (isCsm ? 'text-[#7C3AED]' : isMlh ? 'text-emerald-700' : 'text-[#2B8DB8]') : 'text-white hover:text-white/80'}`}>
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.short}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Room tabs */}
        {showRoomTabs && (
          <div className="flex gap-2 sm:gap-3 px-3 sm:px-6 pt-4 sm:pt-5 pb-2 overflow-x-auto">
            {activeRooms.map(room => (
              <button key={room} onClick={() => setActiveRoom(room)}
                className={`px-4 sm:px-6 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${activeRoom === room ? 'text-white shadow-md' : 'text-white hover:opacity-80'}`}
                style={{ backgroundColor: activeRoom === room ? (isCsm ? '#9F67FF' : isMlh ? '#60a878' : '#7EC8E3') : (isCsm ? '#7C3AED' : isMlh ? '#2D7D46' : '#2B8DB8') }}>
                {isMlh ? room.replace(/Room/gi, 'Machine') : room}
              </button>
            ))}
            {showAlarmTab && (
              <button onClick={() => setActiveRoom('Alarm' as any)}
                className={`px-4 sm:px-6 py-2 rounded-full text-sm font-semibold transition-all whitespace-nowrap flex-shrink-0 ${activeRoom === 'Alarm' ? 'text-white shadow-md' : 'text-white hover:opacity-80'}`}
                style={{ backgroundColor: activeRoom === 'Alarm' ? '#60a878' : '#9C27B0' }}>
                Alarm
              </button>
            )}
          </div>
        )}

        {/* EMS tab content */}
        {!isMlh && !isCsm && activeEmsTab === 'timings' && <EmsTimingsTab activeRoom={activeEmsRoom} deviceId={deviceId} readOnly={readOnly} />}
        {!isMlh && !isCsm && activeEmsTab === 'manual' && <EmsManualTab key={`manual-${activeEmsRoom}`} activeRoom={activeEmsRoom} deviceId={deviceId} readOnly={readOnly} />}
        {!isMlh && !isCsm && activeEmsTab === 'pump' && <EmsPumpTab key={`pump-${activeEmsRoom}`} activeRoom={activeEmsRoom} deviceId={deviceId} readOnly={readOnly} />}
        {!isMlh && !isCsm && activeEmsTab === 'recipes' && <EmsRecipesTab deviceId={deviceId} readOnly={readOnly} />}
        {!isMlh && !isCsm && activeEmsTab === 'limits' && <EmsLimitsTab activeRoom={activeEmsRoom} deviceId={deviceId} readOnly={readOnly} />}

       {/* MLH tab content */}
        {isMlh && !isMlh500 && activeMlhTab === 'timings' && <MlhTimingsTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh500 && activeMlhTab === 'timings' && <Mlh500TimingsTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh && !isMlh500 && activeMlhTab === 'manual' && <MlhManualTab key={`manual-${activeMlhRoom}`} activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh500 && activeMlhTab === 'manual' && <Mlh500ManualTab key={`manual500-${activeMlhRoom}`} activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh500 && !isDefrost && activeMlhTab === 'cycle' && <Mlh500CycleTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh250Cycle && activeMlhTab === 'cycle' && <Mlh500CycleTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} singleComp />}
        {isDefrost && activeMlhTab === 'defrost' && <MlhDefrostTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh && activeMlhTab === 'calibration' && <MlhCalibrationTab key={`mlh-calib-${activeMlhRoom}`} activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}
        {isMlh && activeMlhTab === 'enabled-rooms' && <MlhEnabledRoomsTab deviceId={deviceId} readOnly={readOnly} />}
        {isMlh && activeMlhTab === 'limits' && <MlhLimitsTab activeRoom={activeMlhRoom} deviceId={deviceId} readOnly={readOnly} />}

        {/* CSM tab content */}
        {isCsm && activeCsmTab === 'timings' && <CsmTimingsTab deviceId={deviceId} readOnly={readOnly} />}
        {isCsm && activeCsmTab === 'manual' && <CsmManualTab deviceId={deviceId} readOnly={readOnly} />}
        {isCsm && activeCsmTab === 'unit-time' && <CsmUnitTimeTab deviceId={deviceId} readOnly={readOnly} />}
        {isCsm && activeCsmTab === 'calibration' && <CsmCalibrationTab deviceId={deviceId} readOnly={readOnly} />}
        {isCsm && activeCsmTab === 'limits' && <CsmLimitsTab deviceId={deviceId} readOnly={readOnly} />}
      </div>

      <div className="border-t border-gray-200 mt-12 py-6">
        <p className="text-center text-gray-500 text-sm">© 2026 Mech Air. All rights reserved.</p>
      </div>

      {showSupervisorModal && <AddSupervisorModal deviceId={deviceId} onClose={() => setShowSupervisorModal(false)} />}
    </div>
  )
}
