import assert from 'node:assert/strict'
import { test } from 'node:test'
import { searchCampus } from '../../src/utils/campusSearch.js'

const buildings = [
  { id: 'a', name: '工学部Ａ棟', rooms: [{ name: 'Ａ １０１教室' }, { name: '実験室' }] },
  { id: 'b', name: '理学部棟', rooms: [{ name: 'a101' }] },
  { id: 'c', name: '共通教育棟', rooms: [] },
]

test('空白だけの検索は建物一覧に戻り、該当なしの場合は両方とも空になる', () => {
  assert.deepEqual(searchCampus(buildings, ' 　 '), { buildings, rooms: [] })
  assert.deepEqual(searchCampus(buildings, '.*'), { buildings: [], rooms: [] })
})

test('全角・半角、英字の大小、空白を揃えて建物名と教室名をそれぞれ部分一致で探す', () => {
  const results = searchCampus(buildings, 'a')
  assert.deepEqual(results.buildings, [buildings[0]])
  assert.deepEqual(results.rooms, [
    { building: buildings[0], room: buildings[0].rooms[0] },
    { building: buildings[1], room: buildings[1].rooms[0] },
  ])
  assert.deepEqual(searchCampus(buildings, ' a　１０1 '), { buildings: [], rooms: results.rooms })
})

test('建物名だけが一致した場合は建物だけを返し、教室未登録の建物も対象にする', () => {
  assert.deepEqual(searchCampus(buildings, '工学部 a 棟'), { buildings: [buildings[0]], rooms: [] })
  assert.deepEqual(searchCampus(buildings, '共通'), { buildings: [buildings[2]], rooms: [] })
})
