export const ROUTING_KEYS = {
  LOAN_REQUESTED:      'loan.requested',
  CREDIT_APPROVED:     'credit.approved',
  CREDIT_DENIED:       'credit.denied',
  FRAUD_CHECK_PASSED:  'fraud.check.passed',
  FRAUD_CHECK_FAILED:  'fraud.check.failed',
  LOAN_APPROVED:       'loan.approved',
  LOAN_DENIED:         'loan.denied',
  FUNDS_DISBURSED:     'funds.disbursed',
  DISBURSEMENT_FAILED: 'disbursement.failed',
} as const

export type RoutingKey = typeof ROUTING_KEYS[keyof typeof ROUTING_KEYS]

export interface BaseEvent {
  eventId:    string
  loanId:     string
  timestamp:  string
  routingKey: RoutingKey
}

export interface LoanRequestedEvent extends BaseEvent {
  routingKey:  'loan.requested'
  applicantId: string
  amount:      number
  currency:    string
}

export interface CreditApprovedEvent extends BaseEvent {
  routingKey:  'credit.approved'
  creditScore: number
}

export interface CreditDeniedEvent extends BaseEvent {
  routingKey: 'credit.denied'
  reason:     string
}

export interface FraudCheckPassedEvent extends BaseEvent {
  routingKey: 'fraud.check.passed'
  riskScore:  number
}

export interface FraudCheckFailedEvent extends BaseEvent {
  routingKey: 'fraud.check.failed'
  reason:     string
  riskScore:  number
}

export interface LoanApprovedEvent extends BaseEvent {
  routingKey: 'loan.approved'
}

export interface LoanDeniedEvent extends BaseEvent {
  routingKey: 'loan.denied'
  reason:     string
}

export interface FundsDisbursedEvent extends BaseEvent {
  routingKey:  'funds.disbursed'
  disbursedAt: string
}

export interface DisbursementFailedEvent extends BaseEvent {
  routingKey: 'disbursement.failed'
  reason:     string
}

export type SagaEvent =
  | LoanRequestedEvent
  | CreditApprovedEvent
  | CreditDeniedEvent
  | FraudCheckPassedEvent
  | FraudCheckFailedEvent
  | LoanApprovedEvent
  | LoanDeniedEvent
  | FundsDisbursedEvent
  | DisbursementFailedEvent
