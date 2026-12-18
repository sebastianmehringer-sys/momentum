import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countdownLabel, daysBetween, formatDuration } from './dates'
import type { EventItem, Subtask } from './db'
import { eventProgress, parseNumber } from './progress'

function event(patch: Partial<EventItem>): EventItem {
  return {
    id: 'e1',
    user_id: 'u1',
    created_at: '',
    updated_at: '',
    deleted_at: null,
    category_id: null,
    title: 'Test',
    type: 'project',
    progress_mode: 'checklist',
    start_date: null,
    due_date: null,
    current_value: null,
    target_value: null,
    unit: null,
    note: null,
    source: 'manual',
    calendar_uid: null,
    status: 'active',
    completed_at: null,
    ...patch,
  }
}

function subtasks(done: number, total: number): Subtask[] {
  return Array.from({ length: total }, (_, i) => ({
    id: `s${i}`,
    user_id: 'u1',
    created_at: '',
    updated_at: '',
    deleted_at: null,
    event_id: 'e1',
    title: `Aufgabe ${i}`,
    done: i < done,
    done_at: null,
    sort_order: i,
  }))
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 10, 14, 12, 0, 0)) // 14.11.2026
})
afterEach(() => vi.useRealTimers())

describe('Datum', () => {
  it('zählt Tage auch über die Zeitumstellung richtig', () => {
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2)
    expect(daysBetween('2026-11-14', '2026-11-26')).toBe(12)
    expect(daysBetween('2026-11-14', '2026-11-13')).toBe(-1)
  })
  it('beschriftet Countdowns', () => {
    expect(countdownLabel('2026-11-26')).toBe('noch 12 Tage')
    expect(countdownLabel('2026-11-15')).toBe('morgen')
    expect(countdownLabel('2026-11-14')).toBe('heute')
    expect(countdownLabel('2026-11-11')).toBe('vor 3 Tagen')
  })
  it('schreibt lange Zeiträume in Jahren, Monaten und Tagen', () => {
    // 525 Tage ab 14.11.2026 = 23.04.2028
    expect(countdownLabel('2028-04-23')).toBe('noch 1 Jahr, 5 Monate')
    expect(countdownLabel('2028-06-20')).toBe('noch 1 Jahr, 7 Monate')
    expect(countdownLabel('2028-11-14')).toBe('noch 2 Jahre')
    expect(countdownLabel('2029-01-20')).toBe('noch 2 Jahre, 2 Monate')
    expect(countdownLabel('2027-02-26')).toBe('noch 3 Monate, 12 Tage')
    expect(countdownLabel('2026-12-14')).toBe('noch 1 Monat')
    expect(countdownLabel('2026-12-15')).toBe('noch 1 Monat, 1 Tag')
    expect(countdownLabel('2026-12-13')).toBe('noch 29 Tage')
    expect(countdownLabel('2026-11-16')).toBe('noch 2 Tage')
  })
  it('rückwärts mit „vor“', () => {
    expect(countdownLabel('2025-11-14')).toBe('vor 1 Jahr')
    expect(countdownLabel('2024-09-01')).toBe('vor 2 Jahren, 2 Monaten')
    expect(countdownLabel('2026-10-14')).toBe('vor 1 Monat')
  })
  it('Monatsenden', () => {
    expect(formatDuration('2026-01-31', '2026-03-01')).toBe('1 Monat, 1 Tag')
    expect(formatDuration('2026-01-31', '2026-02-28')).toBe('28 Tage')
    expect(formatDuration('2024-02-29', '2025-02-28')).toBe('11 Monate, 30 Tage')
    expect(formatDuration('2024-02-29', '2025-03-01')).toBe('1 Jahr')
  })
})

describe('Fortschritt', () => {
  it('Checkliste: 3 von 5 = 60 %', () => {
    const p = eventProgress(event({}), subtasks(3, 5))
    expect(p.ratio).toBeCloseTo(0.6)
    expect(p.complete).toBe(false)
  })
  it('Checkliste: leer ist nicht erledigt, komplett ist erledigt', () => {
    expect(eventProgress(event({}), []).complete).toBe(false)
    expect(eventProgress(event({}), subtasks(4, 4)).complete).toBe(true)
  })
  it('Zahlenwert: 800 € von 2.000 €', () => {
    const p = eventProgress(event({ progress_mode: 'numeric', current_value: 800, target_value: 2000, unit: '€' }), [])
    expect(p.ratio).toBeCloseTo(0.4)
    expect(p.label).toBe('800 € von 2.000 €')
    expect(p.complete).toBe(false)
  })
  it('Zahlenwert: über dem Ziel bleibt bei 100 % und ist erledigt', () => {
    const p = eventProgress(event({ progress_mode: 'numeric', current_value: 2500, target_value: 2000 }), [])
    expect(p.ratio).toBe(1)
    expect(p.complete).toBe(true)
  })
  it('Zeit: (heute − Start) / (Ende − Start)', () => {
    const p = eventProgress(event({ progress_mode: 'time', start_date: '2026-11-04', due_date: '2026-11-24' }), [])
    expect(p.ratio).toBeCloseTo(0.5)
    expect(p.complete).toBe(false)
  })
  it('Zeit: am letzten Tag noch offen, am Tag danach erledigt', () => {
    const last = event({ progress_mode: 'time', start_date: '2026-11-01', due_date: '2026-11-14' })
    expect(eventProgress(last, []).complete).toBe(false)
    const over = event({ progress_mode: 'time', start_date: '2026-11-01', due_date: '2026-11-13' })
    expect(eventProgress(over, []).complete).toBe(true)
  })
  it('Termin ohne Checkliste: nur Countdown', () => {
    const p = eventProgress(event({ type: 'appointment', progress_mode: 'countdown', due_date: '2026-11-26' }), [])
    expect(p.ratio).toBeNull()
    expect(p.label).toBe('noch 12 Tage')
  })
  it('Termin mit Checkliste: Fortschritt nach Checkliste, erledigt erst wenn vorbei', () => {
    const e = event({ type: 'appointment', progress_mode: 'countdown', due_date: '2026-11-26' })
    const p = eventProgress(e, subtasks(2, 2))
    expect(p.ratio).toBe(1)
    expect(p.complete).toBe(false)
    expect(eventProgress({ ...e, due_date: '2026-11-13' }, []).complete).toBe(true)
  })
})

describe('Zahlen-Eingabe', () => {
  it('versteht deutsche und englische Schreibweise', () => {
    expect(parseNumber('2.000')).toBe(2000)
    expect(parseNumber('2000')).toBe(2000)
    expect(parseNumber('12,5')).toBe(12.5)
    expect(parseNumber('12.5')).toBe(12.5)
    expect(parseNumber('1.234,56')).toBe(1234.56)
    expect(parseNumber('-50')).toBe(-50)
    expect(parseNumber('')).toBeNull()
    expect(parseNumber('abc')).toBeNull()
  })
})
