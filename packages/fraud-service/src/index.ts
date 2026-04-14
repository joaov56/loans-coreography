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
  type CreditApprovedEvent,
  type FraudCheckPassedEvent,
  type FraudCheckFailedEvent,
  type SagaEvent,
} from '@coreography/shared'

const SERVICE = 'fraud-service'
const QUEUE   = 'fraud-service.queue'
const logger  = createLogger(SERVICE)

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}

async function runFraudCheck(event: CreditApprovedEvent, ch: Channel): Promise<void> {
  // Simulate ML-based fraud model (200–700ms)
  await sleep(200 + Math.random() * 500)

  const riskScore = Math.random() // 0.0 (safe) → 1.0 (high risk)
  const passed    = riskScore < 0.15 // 85% pass rate

  if (passed) {
    const out: FraudCheckPassedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.FRAUD_CHECK_PASSED,
      timestamp:  new Date().toISOString(),
      riskScore:  Number(riskScore.toFixed(4)),
    }
    publish(ch, out)
    logger.info('Fraud check passed', { loanId: event.loanId, riskScore: riskScore.toFixed(4) })
  } else {
    const out: FraudCheckFailedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.FRAUD_CHECK_FAILED,
      timestamp:  new Date().toISOString(),
      reason:     `Risk score ${riskScore.toFixed(4)} exceeds threshold of 0.15`,
      riskScore:  Number(riskScore.toFixed(4)),
    }
    publish(ch, out)
    logger.warn('Fraud check failed', { loanId: event.loanId, riskScore: riskScore.toFixed(4) })
  }
}

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  await assertQueue(ch, QUEUE, [ROUTING_KEYS.CREDIT_APPROVED])

  await consume(ch, QUEUE, async (event: SagaEvent) => {
    if (event.routingKey !== ROUTING_KEYS.CREDIT_APPROVED) return
    logger.info('Processing credit.approved', { loanId: event.loanId })
    await runFraudCheck(event as CreditApprovedEvent, ch)
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
