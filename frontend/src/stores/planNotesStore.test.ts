// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  PLAN_NOTE_FIELD_ORDER,
  notesForStep,
  notesOrdered,
  useNotesForPlanCard,
  usePlanNotesForStep,
  usePlanNotesStore,
} from './planNotesStore'
import type { NewPlanNote, PlanNote, PlanNoteField } from './planNotesStore'

const resetStore = (): void => {
  usePlanNotesStore.setState({ planPath: null, notes: [], nextIndex: 0 })
}

const add = (stepId: string, field: PlanNoteField, text: string, quote?: string): PlanNote => {
  const input: NewPlanNote = { stepId, field, text, ...(quote !== undefined ? { quote } : {}) }
  return usePlanNotesStore.getState().addNote(input)
}

type PlanNotesSlice = ReturnType<typeof usePlanNotesStore.getState>
const state = (): PlanNotesSlice => usePlanNotesStore.getState()

describe('planNotesStore actions (add/remove/clear)', () => {
  beforeEach(resetStore)

  it('addNote appends the note with a generated id and insertion index 0', () => {
    const created = add('s1', 'what', 'needs a metric')
    const notes = state().notes
    expect(notes).toHaveLength(1)
    expect(notes[0]).toBe(created)
    expect(created.id).toBe('note-0')
    expect(created.stepId).toBe('s1')
    expect(created.field).toBe('what')
    expect(created.text).toBe('needs a metric')
    expect(created.index).toBe(0)
  })

  it('addNote keeps insertion order and increments the index monotonically', () => {
    const a = add('s1', 'what', 'a')
    const b = add('s2', 'whole_step', 'b')
    const c = add('s1', 'how', 'c')
    expect(state().notes.map((n) => n.id)).toEqual([a.id, b.id, c.id])
    expect([a.index, b.index, c.index]).toEqual([0, 1, 2])
    // Ids stay unique across steps/fields.
    expect(new Set([a.id, b.id, c.id]).size).toBe(3)
  })

  it('addNote stores the quote verbatim — normalization is the feedback builder\'s job', () => {
    const quote = '   ragged\n  quote  '
    const created = add('s1', 'acceptance_criteria', 'note', quote)
    expect(created.quote).toBe(quote)
  })

  it('addNote omits the quote key when no quote is given', () => {
    const created = add('s1', 'where', 'no quote here')
    expect('quote' in created).toBe(false)
  })

  it('removeNote drops the note by id and keeps the others unrenumbered', () => {
    const a = add('s1', 'what', 'a')
    const b = add('s1', 'where', 'b')
    const c = add('s1', 'how', 'c')
    act(() => {
      usePlanNotesStore.getState().removeNote(b.id)
    })
    const notes = state().notes
    expect(notes.map((n) => n.id)).toEqual([a.id, c.id])
    // Indices survive removals so the insertion-order tiebreak stays stable.
    expect(notes.map((n) => n.index)).toEqual([0, 2])
  })

  it('removeNote is a no-op for an unknown id (state identity preserved)', () => {
    add('s1', 'what', 'a')
    const before = state()
    act(() => {
      usePlanNotesStore.getState().removeNote('note-99')
    })
    expect(state()).toBe(before)
  })

  it('clearForPlanIf wipes the notes only when the store is scoped to the given plan', () => {
    usePlanNotesStore.getState().setPlanPath('plans/a.md')
    add('s1', 'what', 'mine')
    act(() => {
      usePlanNotesStore.getState().clearForPlanIf('plans/a.md')
    })
    expect(state().planPath).toBeNull()
    expect(state().notes).toEqual([])
    expect(state().nextIndex).toBe(0)
  })

  it('clearForPlanIf is a no-op for a different plan (another review keeps its notes)', () => {
    usePlanNotesStore.getState().setPlanPath('plans/other.md')
    add('s1', 'what', 'theirs')
    const before = state()
    act(() => {
      usePlanNotesStore.getState().clearForPlanIf('plans/a.md')
    })
    // State identity preserved: the scoped wipe never touches a foreign
    // review's notes — their own card settles them.
    expect(state()).toBe(before)
    expect(state().planPath).toBe('plans/other.md')
    expect(state().notes).toHaveLength(1)
  })

  it('clearForPlanIf(null) clears a null-scoped store but not a plan-scoped one', () => {
    usePlanNotesStore.getState().setPlanPath('plans/a.md')
    add('s1', 'what', 'scoped')
    act(() => {
      usePlanNotesStore.getState().clearForPlanIf(null)
    })
    expect(state().notes).toHaveLength(1)
    act(() => {
      usePlanNotesStore.getState().setPlanPath(null)
    })
    act(() => {
      usePlanNotesStore.getState().clearForPlanIf(null)
    })
    expect(state().planPath).toBeNull()
    expect(state().notes).toEqual([])
  })
})

describe('planNotesStore setPlanPath (reset on plan change)', () => {
  beforeEach(resetStore)

  it('switching to a different plan clears the notes and restarts indices', () => {
    usePlanNotesStore.getState().setPlanPath('plans/v1.md')
    add('s1', 'what', 'stale note')
    act(() => {
      usePlanNotesStore.getState().setPlanPath('plans/v2.md')
    })
    expect(state().planPath).toBe('plans/v2.md')
    expect(state().notes).toEqual([])
    expect(state().nextIndex).toBe(0)
  })

  it('setting the same plan path is a no-op (state identity preserved, notes kept)', () => {
    usePlanNotesStore.getState().setPlanPath('plan.md')
    add('s1', 'what', 'kept')
    const before = state()
    act(() => {
      usePlanNotesStore.getState().setPlanPath('plan.md')
    })
    expect(state()).toBe(before)
    expect(state().notes.map((n) => n.text)).toEqual(['kept'])
  })

  it('setting null resets to the empty state', () => {
    usePlanNotesStore.getState().setPlanPath('plan.md')
    add('s1', 'what', 'a')
    act(() => {
      usePlanNotesStore.getState().setPlanPath(null)
    })
    expect(state().planPath).toBeNull()
    expect(state().notes).toEqual([])
    expect(state().nextIndex).toBe(0)
  })
})

describe('planNotesStore selectors', () => {
  beforeEach(resetStore)

  it('notesForStep returns one step\'s notes in insertion order', () => {
    add('s1', 'what', 'a')
    add('s2', 'whole_step', 'b')
    add('s1', 'how', 'c')
    const result = notesForStep(state().notes, 's1')
    expect(result.map((n) => n.text)).toEqual(['a', 'c'])
  })

  it('notesForStep returns a fresh array (never an alias of the store list)', () => {
    add('s1', 'what', 'a')
    const result = notesForStep(state().notes, 's1')
    expect(result).not.toBe(state().notes)
  })

  it('notesForStep returns an empty array for an unknown step', () => {
    add('s1', 'what', 'a')
    expect(notesForStep(state().notes, 'nope')).toEqual([])
  })

  it('notesOrdered sorts by step position, then field order, then insertion index', () => {
    usePlanNotesStore.getState().setPlanPath('plan.md')
    // Interleaved on purpose: the store order must not pre-sort the result.
    add('s2', 'how', 'a') // idx 0
    add('s1', 'acceptance_criteria', 'b') // idx 1
    add('sX', 'whole_step', 'c') // idx 2 — unknown step
    add('s1', 'what', 'd') // idx 3
    add('s2', 'what', 'e') // idx 4
    add('s2', 'where', 'e2') // idx 5
    add('s1', 'whole_step', 'f') // idx 6
    add('s1', 'what', 'g') // idx 7 — ties with 'd' on step+field, later insertion

    const ordered = notesOrdered(state().notes, ['s1', 's2'])
    expect(ordered.map((n) => `${n.stepId}:${n.field}:${n.text}`)).toEqual([
      // Step 1: whole_step first, then What (insertion order d → g), then AC.
      's1:whole_step:f',
      's1:what:d',
      's1:what:g',
      's1:acceptance_criteria:b',
      // Step 2: What → Where → How (the plan's field order).
      's2:what:e',
      's2:where:e2',
      's2:how:a',
      // Unknown steps sort last, by field then insertion.
      'sX:whole_step:c',
    ])
  })

  it('notesOrdered with an empty step order degrades to field-then-insertion order', () => {
    add('s2', 'how', 'a') // idx 0
    add('s1', 'what', 'b') // idx 1
    add('s1', 'whole_step', 'c') // idx 2
    const ordered = notesOrdered(state().notes, [])
    expect(ordered.map((n) => n.text)).toEqual(['c', 'b', 'a'])
  })

  it('notesOrdered never mutates the input array', () => {
    add('s2', 'how', 'a')
    add('s1', 'what', 'b')
    const input = state().notes
    const snapshot = [...input]
    notesOrdered(input, ['s1', 's2'])
    expect(input).toEqual(snapshot)
  })

  it('exposes the field order constant the sorting relies on', () => {
    expect(PLAN_NOTE_FIELD_ORDER).toEqual({
      whole_step: 0,
      what: 1,
      where: 2,
      how: 3,
      acceptance_criteria: 4,
    })
  })
})

describe('planNotesStore persistence policy', () => {
  it('has no persist middleware — notes die with the review session', () => {
    // zustand's persist middleware exposes a `.persist` API on the created
    // store; its absence is the structural proof that this store never
    // registers storage and never writes localStorage.
    expect((usePlanNotesStore as unknown as { persist?: unknown }).persist).toBeUndefined()
  })
})

describe('planNotesStore hooks', () => {
  // Harness pattern (see e2sStore.test.ts): render the hook through a minimal
  // component and capture its result per render. `tick` is a changing prop so
  // re-renders are forced while the component type stays stable.
  const useStep1Notes = (): PlanNote[] => usePlanNotesForStep('s1')

  let container: HTMLDivElement | null = null
  let root: Root | null = null
  let probeValue: unknown
  let probeRenders = 0
  // The hook of the most recent renderProbe — rerenderProbe reuses it.
  let lastHook: (() => unknown) | null = null

  function HookProbe(props: { useHook: () => unknown; tick: number }): null {
    probeValue = props.useHook()
    probeRenders++
    return null
  }

  function renderProbe(useHook: () => unknown): void {
    unmountProbe()
    lastHook = useHook
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    act(() => {
      root!.render(createElement(HookProbe, { useHook, tick: 0 }))
    })
  }

  function rerenderProbe(tick: number): void {
    act(() => {
      root!.render(createElement(HookProbe, { useHook: lastHook!, tick }))
    })
  }

  function unmountProbe(): void {
    if (root) {
      act(() => {
        root!.unmount()
      })
      root = null
    }
    container?.remove()
    container = null
  }

  const texts = (): string[] => (probeValue as PlanNote[]).map((n) => n.text)

  beforeEach(() => {
    resetStore()
    probeValue = undefined
    probeRenders = 0
    lastHook = null
  })

  afterEach(unmountProbe)

  it('usePlanNotesForStep filters one step and keeps a stable reference across re-renders', () => {
    usePlanNotesStore.getState().setPlanPath('plan.md')
    add('s1', 'what', 'a')

    renderProbe(useStep1Notes)
    const first = probeValue as PlanNote[]
    expect(texts()).toEqual(['a'])

    // Unrelated re-render: same notes reference → useMemo hit → same array.
    rerenderProbe(1)
    expect(probeValue).toBe(first)
    expect(probeRenders).toBe(2)

    // A new s1 note re-derives the list.
    act(() => {
      add('s1', 'how', 'c')
    })
    expect(texts()).toEqual(['a', 'c'])

    // Notes of other steps never leak into this list.
    act(() => {
      add('s2', 'what', 'b')
    })
    expect(texts()).toEqual(['a', 'c'])
  })

  it('usePlanNotesForStep renders an empty list and survives a store reset', () => {
    renderProbe(useStep1Notes)
    expect(texts()).toEqual([])
    act(() => {
      usePlanNotesStore.getState().setPlanPath(null)
    })
    expect(texts()).toEqual([])
  })

  it('useNotesForPlanCard returns the notes only while the store matches the card plan', () => {
    const useCardNotes = () => useNotesForPlanCard('/plans/a.md')
    usePlanNotesStore.getState().setPlanPath('/plans/a.md')
    add('s1', 'what', 'mine')
    renderProbe(useCardNotes)
    expect(texts()).toEqual(['mine'])

    // Another review scopes the store elsewhere — this card stops seeing
    // the notes (they are not its feedback).
    act(() => {
      usePlanNotesStore.getState().setPlanPath('/plans/b.md')
    })
    expect(texts()).toEqual([])
    unmountProbe()

    // A card without a plan_path never sees any notes at all.
    const usePathlessCardNotes = () => useNotesForPlanCard(undefined)
    act(() => {
      usePlanNotesStore.getState().setPlanPath('/plans/a.md')
    })
    renderProbe(usePathlessCardNotes)
    expect(texts()).toEqual([])
  })
})
