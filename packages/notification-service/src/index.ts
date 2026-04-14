import {
  connectWithRetry,
  createChannel,
  assertQueue,
  consume,
  createLogger,
  ROUTING_KEYS,
  type SagaEvent,
  type CreditDeniedEvent,
  type FraudCheckFailedEvent,
  type LoanDeniedEvent,
  type FundsDisbursedEvent,
  type DisbursementFailedEvent,
} from '@coreography/shared'

const SERVICE = 'notification-service'
const QUEUE   = 'notification-service.queue'
const logger  = createLogger(SERVICE)

// All terminal events that require customer notification
const TERMINAL_KEYS = [
  ROUTING_KEYS.CREDIT_DENIED,
  ROUTING_KEYS.FRAUD_CHECK_FAILED,
  ROUTING_KEYS.LOAN_DENIED,
  ROUTING_KEYS.FUNDS_DISBURSED,
  ROUTING_KEYS.DISBURSEMENT_FAILED,
] as const

function buildMessage(event: SagaEvent): { channel: string; body: string } {
  switch (event.routingKey) {
    case 'credit.denied': {
      const e = event as CreditDeniedEvent
      return {
        channel: 'email',
        body: `Your loan application (${e.loanId}) was not approved. Reason: ${e.reason}`,
      }
    }
    case 'fraud.check.failed': {
      const e = event as FraudCheckFailedEvent
      return {
        channel: 'email',
        body: `Your loan application (${e.loanId}) requires additional verification. Please contact support.`,
      }
    }
    case 'loan.denied': {
      const e = event as LoanDeniedEvent
      return {
        channel: 'email',
        body: `Your loan application (${e.loanId}) was declined. Reason: ${e.reason}`,
      }
    }
    case 'funds.disbursed': {
      const e = event as FundsDisbursedEvent
      return {
        channel: 'sms',
        body: `Great news! Your loan (${e.loanId}) has been approved and funds were disbursed at ${e.disbursedAt}.`,
      }
    }
    case 'disbursement.failed': {
      const e = event as DisbursementFailedEvent
      return {
        channel: 'email',
        body: `We encountered an issue disbursing your loan (${e.loanId}). Our team will contact you within 24h.`,
      }
    }
    default:
      return { channel: 'log', body: `Unhandled event ${event.routingKey} for loan ${event.loanId}` }
  }
}

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  // Single queue bound to all terminal routing keys
  await assertQueue(ch, QUEUE, TERMINAL_KEYS)

  await consume(ch, QUEUE, async (event: SagaEvent) => {
    const { channel, body } = buildMessage(event)
    logger.info('Notification sent', {
      loanId:  event.loanId,
      channel,
      outcome: event.routingKey,
      message: body,
    })
    // In production: integrate with SendGrid, Twilio, Firebase, etc.
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
