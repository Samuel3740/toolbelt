import type { ClientModule } from 'claude-code'

type Row = { id: string; title: string; when: string; isCurrent: boolean }
type State = { at: number; asking?: { id: string; action: string } }

// Add a session action here, then handle its name in register.tsx's ui.message.
const ACTIONS: Record<string, { name: string; confirm?: string; onCurrent?: boolean }> = {
  return: { name: 'open' },
  d: { name: 'delete', confirm: 'Delete' },
}

const List: ClientModule<{ rows: Row[]; note: string }, State> = ({ rows, note }, surface) => {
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
      if (!action || (row.isCurrent && !action.onCurrent)) return
      const request = { id: row.id, action: action.name }
      if (action.confirm) surface.setState({ at, asking: request })
      else surface.post(request)
    }
  })

  const room = 15
  const top = Math.max(0, Math.min(at - 7, rows.length - room))

  return (
    <Box flexDirection="column">
      <Text dimColor>d delete</Text>
      {rows.length === 0 && <Text>No sessions.</Text>}
      {rows.slice(top, top + room).map((r, i) => (
        <Text inverse={top + i === at} wrap="truncate">
          {r.when}  {r.title}{r.isCurrent ? ' (current)' : ''}
        </Text>
      ))}
      {state.asking && <Text color="error">Delete "{row?.title}"? This cannot be undone. (y/N)</Text>}
      {note !== '' && <Text color="warning">{note}</Text>}
    </Box>
  )
}

export default List
