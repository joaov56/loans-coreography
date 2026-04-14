# Coreography — Loan Saga

> Implementação do **Saga Pattern com Coreografia** aplicado a um pipeline de concessão de empréstimos, usando **Node.js**, **TypeScript** e **RabbitMQ**.

---

## O que é o Saga Pattern com Coreografia?

No padrão Saga com **coreografia**, não existe um orquestrador central dizendo o que cada serviço deve fazer. Em vez disso, cada serviço **reage a eventos** e **publica o próximo evento** — o fluxo emerge da colaboração entre os serviços.

```
loan-service  →  credit-service  →  fraud-service  →  approval-service  →  disbursement-service
                                                                                     ↓
                                                                         notification-service
                                                                    (escuta todos os desfechos)
```

Cada seta representa um **evento no RabbitMQ** — os serviços nunca se chamam diretamente.

---

## Fluxo da Saga

```
POST /loans
    │
    ▼
loan.requested ──────────────────────────────────────────────────────────────────────────────┐
    │                                                                                         │
    ▼                                                                                         │
[credit-service]                                                                              │
 Score ≥ 650?                                                                                 │
    │ ✅ credit.approved          ❌ credit.denied ──────────────────────────────────────────►│
    ▼                                                                                         │
[fraud-service]                                                                               │
 Risk score < 0.15?                                                                           │
    │ ✅ fraud.check.passed       ❌ fraud.check.failed ────────────────────────────────────►│
    ▼                                                                                         │
[approval-service]                                                                            │
 Underwriter OK?                                                                              │
    │ ✅ loan.approved            ❌ loan.denied ────────────────────────────────────────────►│
    ▼                                                                                         │
[disbursement-service]                                                                        │
 Banking API OK?                                                                              │
    │ ✅ funds.disbursed          ❌ disbursement.failed ────────────────────────────────────►│
    ▼                                                                                         ▼
 SMS de sucesso                                                                    Email de recusa
```

---

## Serviços

| Serviço | Responsabilidade | Escuta | Publica |
|---|---|---|---|
| `loan-service` | API HTTP — entrada da saga | — | `loan.requested` |
| `credit-service` | Análise de crédito (score mínimo 650) | `loan.requested` | `credit.approved` / `credit.denied` |
| `fraud-service` | Detecção de fraude (ML risk score) | `credit.approved` | `fraud.check.passed` / `fraud.check.failed` |
| `approval-service` | Decisão final do underwriter | `fraud.check.passed` | `loan.approved` / `loan.denied` |
| `disbursement-service` | Transferência bancária | `loan.approved` | `funds.disbursed` / `disbursement.failed` |
| `notification-service` | Notifica o cliente sobre o desfecho | todos os eventos terminais | — |

---

## Estrutura do Projeto

```
coreography/
├── docker-compose.yml              ← RabbitMQ (porta 5672 + management UI 15672)
├── package.json                    ← npm workspaces root
└── packages/
    ├── shared/                     ← tipos de eventos, wrapper RabbitMQ, logger
    │   └── src/
    │       ├── events.ts           ← contrato de todos os eventos da saga
    │       ├── rabbitmq.ts         ← conexão com retry, publish, consume
    │       └── logger.ts           ← logger colorido estruturado
    ├── loan-service/               ← Express HTTP API
    ├── credit-service/
    ├── fraud-service/
    ├── approval-service/
    ├── disbursement-service/
    └── notification-service/
```

---

## Pré-requisitos

- [Node.js](https://nodejs.org/) 20+
- [Docker](https://www.docker.com/) (para o RabbitMQ)

---

## Como Rodar

**1. Clone e instale as dependências**

```bash
git clone https://github.com/joaov56/coreography.git
cd coreography
npm install
```

**2. Suba o RabbitMQ**

```bash
docker compose up -d
```

RabbitMQ Management UI disponível em `http://localhost:15672` (usuário: `guest`, senha: `guest`).

**3. Inicie os serviços** (cada um em um terminal separado)

```bash
npm run notification   # terminal 1
npm run credit         # terminal 2
npm run fraud          # terminal 3
npm run approval       # terminal 4
npm run disbursement   # terminal 5
npm run loan           # terminal 6
```

**4. Dispare uma saga**

```bash
curl -X POST http://localhost:3000/loans \
  -H "Content-Type: application/json" \
  -d '{"applicantId": "cliente-123", "amount": 50000, "currency": "BRL"}'
```

Resposta:
```json
{ "loanId": "uuid-aqui", "status": "processing" }
```

Acompanhe os logs nos terminais para ver os eventos fluindo entre os serviços.

---

## Decisões de Design

**Por que coreografia e não orquestração?**
Na orquestração, um serviço central conhece e controla o fluxo inteiro — isso cria acoplamento. Na coreografia, cada serviço só sabe o que precisa fazer e o que publicar. Novos serviços podem entrar no fluxo sem nenhuma mudança nos existentes.

**Por que `prefetch(1)` no consumer?**
Garante que cada consumidor processe uma mensagem por vez, evitando que um serviço lento seja sobrecarregado com mais mensagens do que consegue processar.

**Por que `nack` sem requeue em caso de erro?**
Requeue de mensagens com erro causa loops infinitos. O correto é mandar para uma Dead Letter Queue (DLX) para análise manual — o `nack(msg, false, false)` é o primeiro passo nessa direção.

**Por que um único `topic exchange`?**
Um exchange do tipo `topic` permite roteamento flexível por padrão de routing key (`loan.*`, `credit.*`, etc.), sem precisar criar um exchange por evento.

---

## Stack

- **Runtime:** Node.js 20+ com TypeScript (via `tsx`)
- **Mensageria:** RabbitMQ com `amqplib`
- **HTTP:** Express
- **Monorepo:** npm workspaces
