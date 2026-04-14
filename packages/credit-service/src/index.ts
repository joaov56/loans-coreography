import { v4 as uuidv4 } from 'uuid'
import type { Channel } from 'amqplib'
import {
  connectWithRetry,
  createChannel,
  assertQueue,
  consume,
  publish,
  createLogger,
  ROUTING_KEYS,
  type LoanRequestedEvent,
  type CreditApprovedEvent,
  type CreditDeniedEvent,
  type SagaEvent,
} from '@coreography/shared'

const SERVICE = 'credit-service'
const QUEUE   = 'credit-service.queue'
const logger  = createLogger(SERVICE)

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}

async function analyzeCredit(event: LoanRequestedEvent, ch: Channel): Promise<void> {
  // Simulate async credit bureau call (300–800ms)
  await sleep(300 + Math.random() * 500)

  const creditScore = Math.floor(300 + Math.random() * 551) // 300–850
  const withinLimit = event.amount <= 500_000
  const approved    = creditScore >= 650 && withinLimit

  if (approved) {
    const out: CreditApprovedEvent = {
      eventId:     uuidv4(),
      loanId:      event.loanId,
      routingKey:  ROUTING_KEYS.CREDIT_APPROVED,
      timestamp:   new Date().toISOString(),
      creditScore,
    }
    publish(ch, out)
    logger.info('Credit approved', { loanId: event.loanId, creditScore })
  } else {
    const reason = !withinLimit
      ? `Amount ${event.amount} exceeds maximum of 500,000`
      : `Credit score ${creditScore} below minimum of 650`

    const out: CreditDeniedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.CREDIT_DENIED,
      timestamp:  new Date().toISOString(),
      reason,
    }
    publish(ch, out)
    logger.warn('Credit denied', { loanId: event.loanId, creditScore, reason })
  }
}

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  await assertQueue(ch, QUEUE, [ROUTING_KEYS.LOAN_REQUESTED])

  await consume(ch, QUEUE, async (event: SagaEvent) => {
    if (event.routingKey !== ROUTING_KEYS.LOAN_REQUESTED) return
    logger.info('Processing loan.requested', { loanId: event.loanId })
    await analyzeCredit(event as LoanRequestedEvent, ch)
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
