import { useState, useEffect, useRef, useCallback } from 'react'
import { MiniCodeMirrorField } from './MiniCodeMirrorField'
import { parsePlanMarkdown, serializePlanMarkdown, type ParsedPlan, type ParsedStep } from '@/lib/planParser'
import { writeFile } from '@/api/files'
import { useFileViewerStore } from '@/stores/fileViewerStore'
import { useSessionStore } from '@/stores/sessionStore'

const fields = {
  what: 'What',
  where: 'Where',
  how: 'How',
  acceptanceCriteria: 'Acceptance Criteria',
}
type PlanField = keyof typeof fields

function PlanStepCard({ step, index, onFieldChange }: {
  step: ParsedStep
  index: number
  onFieldChange: (index: number, field: PlanField, value: string) => void
}) {
  return (
    <section className="rounded-lg border border-border p-4 space-y-3">
      <h3 className="text-base font-medium">{step.title}</h3>
      {(Object.keys(fields) as PlanField[]).map((field) => (
        <div key={field}>
          <div className="mb-1 text-xs text-muted-foreground">{fields[field]}</div>
          <MiniCodeMirrorField
            value={step[field]}
            ariaLabel={`Step ${index + 1} ${fields[field]}`}
            onChange={(value) => onFieldChange(index, field, value)}
            lineWrapping
          />
        </div>
      ))}
    </section>
  )
}

export function PlanEditor({ content, path }: { content: string; path: string }) {
  const activeSessionId = useSessionStore((s) => s.activeSessionId)
  const [parsed, setParsed] = useState<ParsedPlan>(() => parsePlanMarkdown(content))
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingPlanRef = useRef<ParsedPlan | null>(null)
  const lastSavedRef = useRef(content)
  const pathRef = useRef(path)
  const sessionIdRef = useRef(activeSessionId)
  pathRef.current = path
  sessionIdRef.current = activeSessionId

  // Re-parse when content prop changes (e.g., file reload)
  useEffect(() => {
    setParsed(parsePlanMarkdown(content))
    lastSavedRef.current = content
  }, [content])

  const saveNow = useCallback((plan: ParsedPlan) => {
    const md = serializePlanMarkdown(plan)
    if (md !== lastSavedRef.current) {
      lastSavedRef.current = md
      const planPath = pathRef.current
      const viewer = useFileViewerStore.getState()
      const before = viewer.files[planPath]
      writeFile(sessionIdRef.current ?? '', planPath, md).then(() => {
        if (before && useFileViewerStore.getState().files[planPath] === before && lastSavedRef.current === md) {
          viewer.setFileContent(planPath, md)
        }
      }).catch(() => { /* ignore save errors */ })
    }
  }, []) // uses pathRef.current, stable across re-renders

  const scheduleSave = useCallback((plan: ParsedPlan) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    pendingPlanRef.current = plan
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      pendingPlanRef.current = null
      saveNow(plan)
    }, 500)
  }, [saveNow])

  // Flush only actual field edits when the viewer closes or changes tabs.
  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        clearTimeout(debounceRef.current)
        debounceRef.current = null
        if (pendingPlanRef.current) saveNow(pendingPlanRef.current)
      }
    }
  }, [saveNow])

  const handleFieldChange = useCallback((stepIndex: number, field: PlanField, value: string) => {
    setParsed((prev) => {
      if (prev.steps[stepIndex]?.[field] === value) return prev
      const newSteps = [...prev.steps]
      newSteps[stepIndex] = { ...newSteps[stepIndex]!, [field]: value }
      const updated = { steps: newSteps }
      scheduleSave(updated)
      return updated
    })
  }, [scheduleSave])

  if (parsed.steps.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground p-4">
        No steps found in plan.
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-auto custom-scrollbar p-4 space-y-6">
      {parsed.steps.map((step, i) => (
        <PlanStepCard key={i} step={step} index={i} onFieldChange={handleFieldChange} />
      ))}
    </div>
  )
}
