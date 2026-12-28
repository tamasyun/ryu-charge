import assert from 'node:assert/strict'
import { test } from 'vitest'
import { createDemoAccount } from '../../../data/demo/account'
import { demoReviews, removeDemoReview, updateDemoReview } from '../demoReviews'

function fixture() {
  const values = new Map<string, string>()
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
  return { demo: createDemoAccount({ storage: () => storage }) }
}

test('only local reviews can be deleted and a room cannot be reviewed twice', () => {
  const { demo } = fixture()
  demo.signIn()
  const [review] = demo.add('reviews', [{ room_id: 'public-room', comment: null, image_url: null, rating: 5 }])
  assert.throws(() => demo.add('reviews', [{ room_id: 'public-room', comment: null, image_url: null, rating: 2 }]), /既に/)
  assert.throws(() => removeDemoReview(demo, 'public-review'), /自分/)
  removeDemoReview(demo, review.id)
  assert.equal(demoReviews(demo, 'public-room').length, 0)
})

test('editing a demo review preserves the review on another room', () => {
  const { demo } = fixture()
  demo.signIn()
  const record = { comment: null, image_url: null, rating: 3 }
  const [first] = demo.add('reviews', [{ ...record, room_id: 'one' }])
  const [second] = demo.add('reviews', [{ ...record, room_id: 'two' }])
  updateDemoReview(demo, first.id, { comment: '追記', rating: 5 })
  assert.equal(demoReviews(demo, 'one')[0].comment, '追記')
  assert.equal(demoReviews(demo, 'two')[0].id, second.id)
  assert.equal(demoReviews(demo, 'two')[0].rating, 3)
})
