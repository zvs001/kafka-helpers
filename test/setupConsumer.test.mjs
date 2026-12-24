// runs against the compiled output, see the `test` script
import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'
import helpers from '../index.js'

const { setupConsumer } = helpers

const flush = () => new Promise(resolve => setImmediate(resolve))

describe('setupConsumer', () => {
  let heartbeat
  let commitOffsets

  beforeEach(() => {
    mock.timers.reset()
    mock.timers.enable({ apis: ['setInterval'] })
    heartbeat = mock.fn(() => Promise.resolve())
    commitOffsets = mock.fn(() => Promise.resolve())
  })

  async function tick(times) {
    for (let i = 0; i < times; i++) {
      mock.timers.tick(3000)
      await flush()
    }
  }

  async function deliver(eachMessage) {
    let config
    await setupConsumer({ run: async value => { config = value }, commitOffsets }, { eachMessage })
    assert.equal(config.autoCommit, false)
    await config.eachMessage({
      topic: 'topic',
      partition: 0,
      message: { offset: '41', value: Buffer.from('{"id":"1"}') },
      heartbeat,
    })
  }

  it('sends heartbeats while a message is being handled, and stops afterwards', async () => {
    await deliver(async ({ data }) => {
      assert.deepEqual(data, { id: '1' })
      await tick(20)
    })
    assert.equal(heartbeat.mock.callCount(), 20)
    assert.deepEqual(commitOffsets.mock.calls[0].arguments[0], [{ topic: 'topic', partition: 0, offset: '42' }])

    await tick(5)
    assert.equal(heartbeat.mock.callCount(), 20)
  })

  it('finishes the message when a heartbeat fails', async () => {
    heartbeat = mock.fn(() => Promise.reject(new Error('The group is rebalancing')))
    await deliver(() => tick(2))
    assert.equal(heartbeat.mock.callCount(), 2)
    assert.equal(commitOffsets.mock.callCount(), 1)
  })

  it('does not commit a message which failed', async () => {
    const error = new Error('handler failed')
    await assert.rejects(deliver(() => Promise.reject(error)), err => err === error)
    assert.equal(commitOffsets.mock.callCount(), 0)

    await tick(5)
    assert.equal(heartbeat.mock.callCount(), 0)
  })

  it('rethrows the original commit error when the group has to be joined again', async () => {
    const cause = Object.assign(new Error('The coordinator is not aware of this member'), { type: 'UNKNOWN_MEMBER_ID' })
    commitOffsets = mock.fn(() => Promise.reject(Object.assign(new Error(cause.message), { cause })))
    await assert.rejects(deliver(() => Promise.resolve()), err => err === cause)
  })
})
