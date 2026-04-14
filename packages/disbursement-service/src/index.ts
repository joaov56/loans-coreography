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
  type LoanApprovedEvent,
  type FundsDisbursedEvent,
  type DisbursementFailedEvent,
  type SagaEvent,
} from '@coreography/shared'

const SERVICE = 'disbursement-service'
const QUEUE   = 'disbursement-service.queue'
const logger  = createLogger(SERVICE)

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms))
}

async function runDisbursement(event: LoanApprovedEvent, ch: Channel): Promise<void> {
  // Simulate banking API call (500ms–1.5s)
  await sleep(500 + Math.random() * 1000)

  // 95% success rate — banking APIs occasionally time out
  const success = Math.random() < 0.95

  if (success) {
    const disbursedAt = new Date().toISOString()
    const out: FundsDisbursedEvent = {
      eventId:     uuidv4(),
      loanId:      event.loanId,
      routingKey:  ROUTING_KEYS.FUNDS_DISBURSED,
      timestamp:   new Date().toISOString(),
      disbursedAt,
    }
    publish(ch, out)
    logger.info('Funds disbursed', { loanId: event.loanId, disbursedAt })
  } else {
    const out: DisbursementFailedEvent = {
      eventId:    uuidv4(),
      loanId:     event.loanId,
      routingKey: ROUTING_KEYS.DISBURSEMENT_FAILED,
      timestamp:  new Date().toISOString(),
      reason:     'Banking API timeout — manual disbursement required',
    }
    publish(ch, out)
    logger.error('Disbursement failed', { loanId: event.loanId })
  }
}

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  await assertQueue(ch, QUEUE, [ROUTING_KEYS.LOAN_APPROVED])

  await consume(ch, QUEUE, async (event: SagaEvent) => {
    if (event.routingKey !== ROUTING_KEYS.LOAN_APPROVED) return
    logger.info('Processing loan.approved', { loanId: event.loanId })
    await runDisbursement(event as LoanApprovedEvent, ch)
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
