import type { Consumer } from 'kafkajs'

const HEARTBEAT_INTERVAL_MS = 3000

/** The broker has dropped this consumer or moved the group on, joining it again is enough. */
const REJOIN_ERROR_TYPES = ['UNKNOWN_MEMBER_ID', 'ILLEGAL_GENERATION', 'REBALANCE_IN_PROGRESS']

export interface ConsumerEachMessageParams<DataType> {
  topic: string
  partition: number
  data: DataType
}

/**
 * KafkaJS sends heartbeats only between messages. Without this a handler which takes longer
 * than `sessionTimeout` gets the consumer removed from the group.
 */
function keepAlive(heartbeat: () => Promise<void>): () => void {
  let lastError = ''
  const timer = setInterval(() => {
    heartbeat().then(() => {
      lastError = ''
    }, (err: Error) => {
      // The handler can not be interrupted, KafkaJS joins the group again once it is done.
      if (err.message !== lastError) {
        console.warn('[kafka] heartbeat failed', err.message)
        lastError = err.message
      }
    })
  }, HEARTBEAT_INTERVAL_MS)

  return () => clearInterval(timer)
}

/**
 * `commitOffsets` wraps a protocol error into KafkaJSNonRetriableError, which stops the consumer
 * for good. KafkaJS joins the group again only when it gets the original error.
 */
function unwrapRejoinError(err: any): unknown {
  return REJOIN_ERROR_TYPES.includes(err?.cause?.type) ? err.cause : err
}

async function setupConsumer<DataType = any>(consumer: Consumer, params: {
  eachMessage(message: ConsumerEachMessageParams<DataType>): any
}): Promise<any> {
  // consumer must be subscribed and connected before it
  await consumer.run({
    autoCommit: false, // must be disabled!!!
    eachMessage: async ({ topic, partition, message, heartbeat }) => {
      const startedAt = Date.now()
      const { value, offset } = message
      const msgPrefix = `${topic} [${partition}](${offset})`
      const stopKeepAlive = keepAlive(heartbeat)

      try {
        const data = JSON.parse(value?.toString() || '')
        console.log(new Date(startedAt).toISOString(), msgPrefix, data)

        await params.eachMessage({
          topic, partition, data,
        })

        console.log(msgPrefix, `Done in ${Date.now() - startedAt}ms`)

        // manage commits manually, because otherwise it commits events when they are errored
        const offsetNext = (BigInt(offset) + BigInt(1)).toString()
        await consumer.commitOffsets([
          { topic, partition, offset: offsetNext },
        ])
      } catch (e) {
        console.error(msgPrefix, e)
        throw unwrapRejoinError(e)
      } finally {
        stopKeepAlive()
      }
    },
  })
}

export default setupConsumer
