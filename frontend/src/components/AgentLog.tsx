import { useEffect, useRef } from 'react'
import type { AgentLog as AgentLogEntry } from '../types/billing'

const AGENT_COLORS: Record<string, string> = {
  DocumentAgent: 'bg-blue-100 text-blue-800',
  ReconciliationAgent: 'bg-purple-100 text-purple-800',
  ExceptionAgent: 'bg-amber-100 text-amber-800',
  Orchestrator: 'bg-teal-100 text-teal-800',
}

const LEVEL_COLORS: Record<string, string> = {
  info: 'text-gray-600',
  warning: 'text-amber-600',
  success: 'text-green-600',
  error: 'text-red-600',
}

const LEVEL_ICONS: Record<string, string> = {
  info: '○',
  warning: '⚠',
  success: '✓',
  error: '✕',
}

interface Props {
  logs: AgentLogEntry[]
}

export default function AgentLog({ logs }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs.length])

  if (logs.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-gray-400">
        No activity yet — start processing to see agent logs
      </div>
    )
  }

  return (
    <div className="h-[480px] overflow-y-auto font-mono text-xs space-y-1 p-1">
      {logs.map((log, i) => (
        <div key={i} className="flex gap-2 items-start py-1 border-b border-gray-50">
          <span className="text-gray-400 flex-shrink-0 w-20 truncate">
            {log.timestamp.slice(11, 19)}
          </span>
          <span className={`flex-shrink-0 px-1.5 py-0.5 rounded text-xs font-medium ${
            AGENT_COLORS[log.agent_name] ?? 'bg-gray-100 text-gray-700'
          }`}>
            {log.agent_name.replace('Agent', '').replace('Billing', '') || log.agent_name}
          </span>
          <span className={`flex-shrink-0 ${LEVEL_COLORS[log.level] ?? 'text-gray-600'}`}>
            {LEVEL_ICONS[log.level]}
          </span>
          <span className={`flex-1 break-words ${LEVEL_COLORS[log.level] ?? 'text-gray-700'}`}>
            {log.message}
          </span>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  )
}
