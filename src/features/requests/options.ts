export const kinds: Record<string, string> = { building: '建物情報', room: '教室情報', outlet: 'コンセント情報', other: 'その他' }
export const actions: Record<string, string> = {
  name: '名称変更', position: '位置修正', add: '建物の新規追加', delete: '削除',
  building: '所属建物の変更', floor: '階数修正', ports: 'AC口数の修正', type: '種類の変更', other: 'その他',
}
export const statuses: Record<string, string> = { pending: '未対応', working: '対応中', done: '対応済み', rejected: '却下', cancelled: '取消' }

export function availableActions(kind: keyof typeof kinds, direct: boolean, linked: boolean) {
  if (kind === 'building') return ['name', 'position', 'delete', 'add', 'other']
  if (kind === 'room') return direct
    ? [...(linked ? ['delete'] : []), 'building', 'other']
    : ['name', 'building', 'floor', 'position', 'delete', 'other']
  if (kind === 'outlet') return direct ? ['type', 'other'] : ['ports', 'position', 'type', 'delete', 'other']
  return ['other']
}

export function automatic(kind: keyof typeof kinds, action: keyof typeof actions) {
  return ['name', 'ports'].includes(action) || (kind === 'outlet' && action === 'position')
}
