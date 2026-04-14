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
  type FraudCheckPassedEvent,
  type LoanApprovedEvent,
  type LoanDeniedEvent,
  type SagaEvent,
} from '@coreography/shared'

const SERVICE = 'approval-service'
const QUEUE   = 'approval-service.queue'
const logger  = createLogger(SERVICE)

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}

async function runApproval(event: FraudCheckPassedEvent, ch: Channel): Promise<void> {
  // Simulate underwriter review (100–400ms)
  await sleep(100 + Math.random() * 300)

  // 90% approval rate — the remaining 10% captures edge cases
  // not caught by credit/fraud checks (e.g., policy rules)
  const approved = Math.random() < 0.9

  if (approved) {
    const out: LoanApprovedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.LOAN_APPROVED,
      timestamp:  new Date().toISOString(),
    }
    publish(ch, out)
    logger.info('Loan approved', { loanId: event.loanId })
  } else {
    const out: LoanDeniedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.LOAN_DENIED,
      timestamp:  new Date().toISOString(),
      reason:     'Underwriter policy denial — does not meet internal portfolio criteria',
    }
    publish(ch, out)
    logger.warn('Loan denied by underwriter', { loanId: event.loanId })
  }
}

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  await assertQueue(ch, QUEUE, [ROUTING_KEYS.FRAUD_CHECK_PASSED])

  await consume(ch, QUEUE, async (event: SagaEvent) => {
    if (event.routingKey !== ROUTING_KEYS.FRAUD_CHECK_PASSED) return
    logger.info('Processing fraud.check.passed', { loanId: event.loanId })
    await runApproval(event as FraudCheckPassedEvent, ch)
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
