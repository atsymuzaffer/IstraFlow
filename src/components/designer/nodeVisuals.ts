import {
  Database, CircleDot,
  ClipboardList,
  Flag,
  GitFork,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import type { NodeType } from '../../domain/types'

export const NODE_TYPE_ICONS: Record<NodeType, LucideIcon> = {
  sql: Database, start: CircleDot,
  form: ClipboardList,
  condition: GitFork,
  approval: ShieldCheck,
  end: Flag,
}
