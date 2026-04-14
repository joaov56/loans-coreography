import amqp, { type ChannelModel, type Channel, type ConsumeMessage } from 'amqplib'
import { createLogger } from './logger.js'
import type { SagaEvent, RoutingKey } from './events.js'

const logger = createLogger('rabbitmq')

export const EXCHANGE      = 'loan-saga'
export const EXCHANGE_TYPE = 'topic'

const RABBITMQ_URL    = process.env.RABBITMQ_URL ?? 'amqp://localhost'
const INITIAL_DELAY   = 1_000
const MAX_DELAY       = 30_000
const MAX_ATTEMPTS    = 10

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

export async function connectWithRetry(): Promise<ChannelModel> {
  let attempt = 0
  let delay   = INITIAL_DELAY

  while (attempt < MAX_ATTEMPTS) {
    try {
      const conn = await amqp.connect(RABBITMQ_URL)
      logger.info('Connected to RabbitMQ', { url: RABBITMQ_URL })
      conn.on('error', err => logger.error('Connection error', { err: err.message }))
      conn.on('close', () => logger.warn('Connection closed — consider restarting the service'))
      return conn
    } catch (err: any) {
      attempt++
      logger.warn(`Connection attempt ${attempt}/${MAX_ATTEMPTS} failed — retrying`, {
        error:   err.message,
        retryIn: `${delay}ms`,
      })
      if (attempt >= MAX_ATTEMPTS) throw new Error(`Could not connect to RabbitMQ after ${MAX_ATTEMPTS} attempts`)
      await sleep(delay)
      delay = Math.min(delay * 2, MAX_DELAY)
    }
  }

  throw new Error('Exhausted RabbitMQ connection attempts')
}

export async function createChannel(conn: ChannelModel): Promise<Channel> {
  const ch = await conn.createChannel()
  await ch.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true })
  return ch
}

export async function assertQueue(
  ch: Channel,
  queueName: string,
  bindingKeys: ReadonlyArray<RoutingKey>,
): Promise<void> {
  await ch.assertQueue(queueName, { durable: true })
  for (const key of bindingKeys) {
    await ch.bindQueue(queueName, EXCHANGE, key)
    logger.debug('Queue bound', { queue: queueName, routingKey: key })
  }
}

export function publish(ch: Channel, event: SagaEvent): void {
  const payload = Buffer.from(JSON.stringify(event))
  ch.publish(EXCHANGE, event.routingKey, payload, {
    persistent:  true,
    contentType: 'application/json',
  })
  logger.info('Event published', { routingKey: event.routingKey, loanId: event.loanId })
}

export async function consume(
  ch: Channel,
  queueName: string,
  handler: (event: SagaEvent, msg: ConsumeMessage) => Promise<void>,
): Promise<void> {
  // Process one message at a time — avoids overwhelming slow handlers
  ch.prefetch(1)

  await ch.consume(queueName, async (msg) => {
    if (!msg) return // consumer cancelled

    let event: SagaEvent
    try {
      event = JSON.parse(msg.content.toString()) as SagaEvent
    } catch {
      logger.error('Failed to parse message body — discarding', { queue: queueName })
      ch.nack(msg, false, false) // no requeue → dead-letter
      return
    }

    try {
      await handler(event, msg)
      ch.ack(msg)
    } catch (err: any) {
      logger.error('Handler threw — nacking without requeue', {
        queue: queueName,
        error: err.message,
      })
      ch.nack(msg, false, false)
    }
  })

  logger.info('Consuming queue', { queue: queueName })
}
