import express from 'express'
import { v4 as uuidv4 } from 'uuid'
import {
  connectWithRetry,
  createChannel,
  publish,
  createLogger,
  ROUTING_KEYS,
  type LoanRequestedEvent,
} from '@coreography/shared'

const SERVICE = 'loan-service'
const logger  = createLogger(SERVICE)
const PORT    = Number(process.env.PORT ?? 3000)

async function main() {
  const conn = await connectWithRetry()
  const ch   = await createChannel(conn)

  const app = express()
  app.use(express.json())

  // POST /loans — entry point of the entire saga
  app.post('/loans', (req, res) => {
    const { applicantId, amount, currency = 'USD' } = req.body

    if (!applicantId || !amount) {
      res.status(400).json({ error: 'applicantId and amount are required' })
      return
    }

    const loanId = uuidv4()
    const event: LoanRequestedEvent = {
      eventId:    uuidv4(),
      loanId,
      routingKey: ROUTING_KEYS.LOAN_REQUESTED,
      timestamp:  new Date().toISOString(),
      applicantId: String(applicantId),
      amount:     Number(amount),
      currency:   String(currency),
    }

    publish(ch, event)
    logger.info('Loan request received — saga started', { loanId, applicantId, amount })

    res.status(202).json({ loanId, status: 'processing' })
  })

  app.get('/health', (_req, res) => res.json({ ok: true, service: SERVICE }))

  app.listen(PORT, () => {
    logger.info(`${SERVICE} listening`, { port: PORT })
  })
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
