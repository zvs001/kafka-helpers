
Provides manual commit implementation for kafkajs.

[![npm](https://img.shields.io/npm/v/@zvs001/kafka-helpers)](https://www.npmjs.com/package/@zvs001/kafka-helpers)

## Install

``yarn add @zvs001/kafka-helpers``

or 

```npm i -S @zvs001/kafka-helpers```


## Usage

Code example:

```tsx
import { setupConsumer } from '@zvs001/kafka-helpers'

const consumer = kafka.consumer({
  groupId: `group`,
})

await setupConsumer(consumer, {
  eachMessage(message: { topic: string; partition: number; data: any }) {
    const { topic, data } = message

    // ...
  },
})

```

## Long running handlers

Heartbeats are sent while `eachMessage` is running, so a handler may take longer than the
`sessionTimeout` of the consumer. If the consumer is removed from the group anyway, it joins the
group again and the message is delivered once more, so handlers should be idempotent.

A consumer can not join the group again in the middle of a handler. When another consumer joins,
the group waits for `rebalanceTimeout` (60 seconds by default) and then gives the message to
another consumer. Set it above the longest handler if several consumers share a group:

```tsx
const consumer = kafka.consumer({
  groupId: `group`,
  rebalanceTimeout: 30 * 60 * 1000,
})
```
