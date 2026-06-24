import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { BillingCycleState, BillingException, InstructionRule, KpiMetrics } from '../types/billing'

const BASE = '/api'

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<T>
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(BASE + url)
  if (!res.ok) throw new Error(await res.text())
  return res.json() as Promise<T>
}

export function useStartBillingCycle() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => post<{ cycle_id: string }>('/billing/process'),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cycle'] })
    },
  })
}

export function useBillingStatus(cycleId: string | null) {
  return useQuery<BillingCycleState>({
    queryKey: ['cycle', cycleId],
    queryFn: () => get<BillingCycleState>(`/billing/${cycleId}/status`),
    enabled: !!cycleId,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (!status || status === 'complete' || status === 'error') return false
      return 2000
    },
  })
}

export function useResolveException(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ exceptionId, resolution, notes }: {
      exceptionId: string
      resolution: string
      notes?: string
    }) =>
      post<BillingException>(
        `/billing/${cycleId}/exceptions/${exceptionId}/resolve`,
        { resolution, notes: notes ?? '' },
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cycle', cycleId] })
    },
  })
}

export function useConfirmAdjustments(cycleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => post<{ confirmed: number }>(`/billing/${cycleId}/adjustments/confirm`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cycle', cycleId] })
    },
  })
}

export function useKpis(cycleId: string | null) {
  return useQuery<KpiMetrics>({
    queryKey: ['kpis', cycleId],
    queryFn: () => get<KpiMetrics>(`/billing/${cycleId}/kpis`),
    enabled: !!cycleId,
    refetchInterval: (query) => {
      const data = query.state.data
      return data ? false : 3000
    },
  })
}

export function useInstructions(cycleId: string | null) {
  return useQuery<InstructionRule[]>({
    queryKey: ['instructions', cycleId],
    queryFn: () => get<InstructionRule[]>(`/billing/${cycleId}/instructions`),
    enabled: !!cycleId,
  })
}

export function useKnowledgeQuery() {
  return useMutation({
    mutationFn: ({ query, collection }: { query: string; collection?: string }) =>
      post<Array<{ text: string; metadata: Record<string, unknown>; distance: number }>>(
        '/rag/query',
        { query, collection },
      ),
  })
}
