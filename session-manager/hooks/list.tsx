import type { ClientModule } from 'claude-code'
import type { Row } from './register'

type State = { at: number; asking?: { key: string; action: string } }

// Add a session action here, then handle its name in register.tsx's ui.message.
const ACTIONS: Record<string, { name: string; confirm?: string; onLocked?: boolean }> = {
  return: { name: 'open' },
  d: { name: 'delete', confirm: 'Delete' },
  a: { name: 'scope', onLocked: true },
}

const List: ClientModule<{ rows: Row[]; isAll: boolean; note: string }, State> = ({ rows, isAll, note }, surface) => {
  const { Box, Text } = surface.elements
  const state = surface.state ?? { at: 0 }
  const at = Math.max(0, Math.min(state.at, rows.length - 1))
  const row = rows[at]

  surface.onKey(({ key }) => {
    if (!row) return
    const k = key.toLowerCase()
    if (state.asking) {
      if (k === 'y') surface.post(state.asking)
      surface.setState({ at })
    } else if (k === 'up') surface.setState({ at: Math.max(0, at - 1) })
    else if (k === 'down') surface.setState({ at: Math.min(rows.length - 1, at + 1) })
    else {
      const action = ACTIONS[k]
      if (!action || (row.isLocked && !action.onLocked)) return
      const request = { key: row.key, action: action.name }
      if (action.confirm) surface.setState({ at, asking: request })
      else surface.post(request)
    }
  })

  const target = rows.find(r => r.key === state.asking?.key)
  const agents = rows.filter(r => r.key.startsWith(`${target?.key}/`)).length
  const room = 15
  const top = Math.max(0, Math.min(at - 7, rows.length - room))

  return (
    <Box flexDirection="column">
      <Text dimColor>↑↓ move · Enter resume · d delete · a switch project view · Esc close · ● current session</Text>
      <Text color="warning">
        {isAll ? 'Showing all projects. Press a to show only this project.' : 'Showing this project only. Press a to show sessions from all projects.'}
      </Text>
      {rows.length === 0 && <Text>No sessions.</Text>}
      {rows.slice(top, top + room).map((r, i) => (
        <Text inverse={top + i === at} wrap="truncate">
          {r.isCurrent ? '● ' : '  '}{r.when}  {r.isAgent ? '  └ ' : isAll ? `[${r.where.split(/[\\/]/).filter(Boolean).pop()}] ` : ''}{r.title}{r.isCurrent ? ' (current)' : ''}
        </Text>
      ))}
      {target && (
        <Text color="error">
          Delete "{target.title}"{agents > 0 ? ` and its ${agents} subagent record(s)` : ''}? {target.where}, last used {target.when}. This cannot be undone. (y/N)
        </Text>
      )}
      {note !== '' && <Text color="warning">{note}</Text>}
    </Box>
  )
}

export default List
