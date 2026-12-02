# Contrato de eventos e REST (v1.1)

Status: **aprovado** pelo Deve Front end (revisão de `5f07a7a`); ajustes de segurança do Cyber aplicados em seguida. Dono: Dev beck end.
O backend é a fonte de verdade. O front só reage a snapshot + eventos e nunca calcula estado de negócio.

## 1. Convenções

- Base REST `http://127.0.0.1:8791/api/v1`; WebSocket `ws://127.0.0.1:8791/ws/v1` (WebSocket puro, JSON, sem STOMP).
- JSON em camelCase. Datas ISO-8601 UTC com segundos. Dinheiro, preço e volume: **string decimal** (`"35.00"`).
- IDs são strings opacas. Enums em MAIÚSCULAS; o front deve **ignorar tipos de evento e campos desconhecidos**.
- `simTime` = relógio da sessão (replay); `recordedAt` = relógio real.

### Enums
| Nome | Valores |
|---|---|
| `Floor` | `LAB` (1), `SIM_DESK` (2), `EXNESS_DEMO` (3), `SENIOR` (4) |
| `Market` | `CRYPTO`, `GOLD`, `SILVER`, `FOREX`, `STOCKS`, `INDICES` |
| `AgentState` | `NORMAL`, `CAUTIOUS`, `REVIEW`, `PAUSED`, `CONFIDENT` |
| `Activity` (só animação) | `WORKING`, `TALKING`, `RESTING`, `WATCHING_TV`, `AT_BOARD`, `WALKING`, `IN_ELEVATOR` |
| `HypothesisStatus` | `PROPOSED`, `TESTING`, `VALIDATED`, `DISCARDED` |
| `Side` | `BUY`, `SELL` |
| `OrderStatus` | `PROPOSED`, `REJECTED`, `SENT`, `PARTIALLY_FILLED`, `FILLED`, `CANCELLED`, `UNKNOWN` |
| `Feed` | `LIVE`, `DELAYED`, `REPLAY` |

`PAUSED` e `REVIEW` bloqueiam ordens novas. `Activity=RESTING` não bloqueia nada.

## 2. Envelope do WebSocket

```json
{ "seq": 42, "eventId": "evt_…", "type": "ORDER_EXECUTED", "v": 1, "sessionId": "ses_…",
  "simTime": "2026-01-05T14:30:00Z", "recordedAt": "2026-12-02T12:00:00Z",
  "agentId": "agt_…", "correlationId": "ord_…", "causationId": "evt_…", "data": { } }
```
- `seq`: inteiro crescente e sem buracos por sessão. `eventId`: único e estável (o mesmo no reenvio).
- `agentId`, `causationId`: `null` quando não se aplicam. `correlationId`: agrupa a história (ordem, hipótese, promoção).
- Entrega **pelo menos uma vez**: o cliente descarta `seq <= lastSeq`.

### Conexão e retomada
1. `GET /snapshot` → estado completo + `sessionId` + `lastSeq`.
2. Abrir `/ws/v1?sessionId=…&afterSeq=<lastSeq>`; o servidor reenvia os eventos com `seq > afterSeq` e segue ao vivo.
3. Se a sessão não existir mais ou o intervalo não puder ser reenviado, o servidor manda `{"type":"RESYNC_REQUIRED"}` (sem `seq`): voltar ao passo 1.
- Heartbeat: ping/pong do protocolo. O WebSocket é **só servidor → cliente**; comandos vão por REST.

## 3. Eventos

`?` = pode ser `null`/ausente. Objetos (`Agent`, `Order`…) na seção 4.

| type | data |
|---|---|
| `SESSION_CHANGED` | `{replay: Replay}` (play, pause, passo, velocidade, fim) |
| `CLOCK_TICK` | `{replay}`; no máx. 4/s |
| `PRICE_BAR` | `{symbol, market, time, open, high, low, close, volume?, feed}`; `time` = instante de **fechamento** da barra |
| `NEWS_RECEIVED` | `{news: News}` |
| `MESSAGE_POSTED` | `{message: Message}` |
| `CALL_STARTED` | `{callId, fromAgentId, toAgentIds: [string], topic: Ref, fromPhone: "DESK"\|"LOUNGE", at}` (v1.1) |
| `CALL_ENDED` | `{callId, summary, lines: [{agentId, text}], outcomeRefs: [Ref], at}` (v1.1) |
| `HYPOTHESIS_CREATED` / `HYPOTHESIS_UPDATED` | `{hypothesis: Hypothesis}` |
| `TEST_STARTED` | `{testId, hypothesisId, strategyId, strategyVersion}` |
| `TEST_FINISHED` | `{test: TestRun}` |
| `ORDER_PROPOSED` | `{order: Order}` |
| `ORDER_REJECTED` | `{order}` com `rejection {code, message}` |
| `ORDER_SENT` | `{order}` |
| `ORDER_EXECUTED` | `{order, fill: {fillId, price, volume, fee, time}}` (um por fill) |
| `ORDER_STATUS_CHANGED` | `{order}` (`CANCELLED`, `UNKNOWN`, estado reconciliado) |
| `PORTFOLIO_CHANGED` | `{account: Account, portfolio?: Portfolio}` |
| `BUDGET_CHANGED` | `{budget: Budget, previousLimit, reasonCode, reason, causeEventId}` |
| `AGENT_STATE_CHANGED` | `{from, to, reasonCode, reason}` |
| `AGENT_ACTIVITY_CHANGED` | `{activity, targetAgentId?}` |
| `REVIEW_STARTED` / `REVIEW_FINISHED` | `{reviewId, reason, outcome?, noteRef}` |
| `PROMOTION_EVALUATED` | `{evaluationId, targetFloor, eligible, criteria: [Criterion]}` |
| `AGENT_PROMOTED` | `{promotionId, fromFloor, toFloor, fromDeskId, toDeskId}` |
| `AGENT_DEMOTED` | `{demotionId, fromFloor, toFloor, toDeskId?, reason}` (`toFloor` igual a `fromFloor` + estado `REVIEW` se o Lab estiver lotado) |
| `ROOKIE_JOINED` | `{agent: Agent, promotionId}` |
| `BROKER_STATUS_CHANGED` | `{broker: BrokerStatus}` |
| `RECONCILIATION_FINISHED` | `{broker, checked, corrected, unresolved}` |
| `GLOBAL_PAUSE_CHANGED` | `{paused, reason}` |

## 4. Objetos

```
Agent        {agentId, name, personality, specialty: Market, floor, deskId, state, activity, strategyId?,
              symbol?, sessionPnl, joinedAt, noteRef}
Desk         {deskId, floor, index}                      // LAB: 4 mesas; demais: ver snapshot
Replay       {sessionId, status: "PAUSED"|"RUNNING"|"FINISHED", simTime, speed, startTime, endTime}
News         {newsId, headline, summary?, source, url?, publishedAt, updatedAt?, feed, markets: [Market]}
Ref          {kind: "NEWS"|"CHART"|"ORDER"|"HYPOTHESIS"|"BACKTEST"|"NOTE"|"CALL", id}
Message      {messageId, fromAgentId, toAgentId?, text, refs: [Ref], time}
Call         {callId, fromAgentId, toAgentIds, topic: Ref, fromPhone, startedAt, endedAt?, summary?,
              lines: [{agentId, text}], outcomeRefs: [Ref]}   // endedAt null = em andamento
Hypothesis   {hypothesisId, authorAgentId, market, title, status, evidence: [Ref], testIds: [string],
              noteRef, updatedAt}
TestRun      {testId, hypothesisId, strategyId, strategyVersion, startedAt, finishedAt,
              development: Metrics, evaluation: Metrics, passed, noteRef}
Metrics      {trades, netPnl, maxDrawdown, winRate}
Order        {orderId, clientOrderId, agentId, symbol, side, volume, requestedPrice?, avgFillPrice?,
              status, fees, rejection?, reason, hypothesisId?, strategyId, strategyVersion, broker,
              createdAt, updatedAt}
Account      {currency:"USD", initialBalance, balance, equity, marginUsed, freeMargin,
              aggregateExposure, globalLimit, allocatedLimits}
Portfolio    {agentId, virtualBalance, realizedPnl, unrealizedPnl, fees, marginUsed,
              positions: [{symbol, side, volume, avgPrice, unrealizedPnl}]}
Budget       {agentId, roundId, limit, balance, nextLimit?, maxLoss, marginUsed}
Criterion    {code, label, required, current, met}
BrokerStatus {broker: "SIMULATOR"|"EXNESS_DEMO"|"BINANCE_TESTNET", connected, accountMode:
              "DEMO"|"REAL"|"UNKNOWN", stateCertain, acceptingOrders, message?}
NoteRef      string = caminho relativo à pasta vault/ (ex.: "Pesquisas/hyp_01.md")
```
Códigos de rejeição: `AGENT_PAUSED`, `AGENT_IN_REVIEW`, `GLOBAL_PAUSE`, `AGENT_LIMIT`, `GLOBAL_LIMIT`, `MARGIN`,
`VOLUME_MIN`, `VOLUME_STEP`, `SYMBOL_CONFLICT_NETTING`, `ACCOUNT_STATE_UNCERTAIN`, `REAL_ACCOUNT`, `DUPLICATE_ORDER`.

### Ligações (v1.1)
Ação social: nunca cria ordem nem muda risco. `callId` é único (evento repetido não cria outra ligação); um agente
participa de uma ligação por vez. O assunto precisa já existir no horário simulado. Resumo e falas só chegam em
`CALL_ENDED`; o resumo também vira `MESSAGE_POSTED` (ref `CALL`) e linha no diário dos participantes. Durante a
ligação os participantes ficam `TALKING`. Ligar entre andares é normal. `summary` e `lines` são **texto não
confiável**: renderizar só como texto.

## 5. REST

### Leitura
| GET | Resposta |
|---|---|
| `/snapshot` | `{sessionId, lastSeq, replay, globalPause, account, brokers, desks, agents, portfolios, budgets, hypotheses, news (últimas 50), messages (últimas 50), calls (últimas 50)}` |
| `/agents/{id}` | `{agent, portfolio, budget, budgetHistory, stateHistory, criteria, orders, lastDecision, tests}` (painel do PC) |
| `/agents/{id}/chart?symbol=` | `{bars, fills: [{fillId, orderId, side, price, volume, fee, time}]}` até `simTime`; `fillId` igual ao de `ORDER_EXECUTED` |
| `/news?before=&limit=` | `{items, nextBefore?}` |
| `/hypotheses?market=` | `{items}` |
| `/tests/{id}` , `/orders/{id}`, `/calls/{id}` | objeto |
| `/notes?ref=<NoteRef>` | `{noteRef, frontmatter, markdown, obsidianUri}` |

**Sem antecipação:** toda leitura e todo evento só incluem dados com `conhecido_em <= simTime`; uma atualização
de notícia só aparece a partir de `updatedAt`.
`/notes` aplica a mesma regra (nota sem `conhecido_em` fica oculta; oculta ou inexistente → `404`) e só serve
arquivos `.md`, com caminho normalizado dentro de `vault/` e sem links simbólicos.

### Comandos
Todo `POST` exige `Content-Type: application/json` (senão `415`) e o header `Idempotency-Key`. Repetir a chave devolve a mesma resposta sem repetir o efeito;
mesma chave com corpo diferente → `409`.
Limites: corpo até 16 KiB (`413`); `reason` até 500 caracteres; `steps` de 1 a 1000; `limit` de `/news` até 100.
Um token local de autenticação para escritas fica reservado (desenho na fase 3). Na fase 3, o registro de
idempotência não guarda corpo com credenciais.

| POST | Corpo |
|---|---|
| `/replay/play`, `/replay/pause` | `{}` |
| `/replay/step` | `{steps}` |
| `/replay/speed` | `{speed}` (1, 2, 5, 10, 60) |
| `/replay/restart` | `{}` → **nova** `sessionId` (clientes recebem `RESYNC_REQUIRED`) |
| `/agents/{id}/pause`, `/agents/{id}/resume` | `{reason?}` |
| `/trading/pause`, `/trading/resume` | `{reason?}` (pausa global) |
| `/brokers/{broker}/connect`, `/brokers/{broker}/disconnect` | fase 3 |

Não há voltar no tempo: para rever, reinicia a sessão. Não existe endpoint para o cliente criar ordem,
promover agente ou mudar regra de risco.

`resume` (por agente ou global) só desfaz a pausa **manual**. Nunca limpa `REVIEW`, `REAL_ACCOUNT` nem
`ACCOUNT_STATE_UNCERTAIN`.

Erros: `application/problem+json` `{title, status, code, detail}`, sem stack trace.
`rejection.message`, `detail`, `reason` e `BrokerStatus.message` são textos escritos pelo próprio backend,
nunca a exceção ou resposta bruta da corretora ou do LLM.

Credenciais (fase 3): somente escrita, nunca aparecem em resposta, evento, log ou nota. Formato definido
depois, com Cyber e Deve beck end2.

`BrokerStatus.acceptingOrders` só é `true` com `accountMode=DEMO` e `stateCertain=true`. Conta MT5 `CONTEST`
é reportada como `UNKNOWN`.

## 6. Idempotência e persistência

- Ordem: `clientOrderId` único, gravado **antes** do envio. Sem resposta da corretora → `UNKNOWN`, reconciliar;
  nunca reenviar sem consultar.
- Promoção: única por `(agentId, fromFloor, evaluationId)`. Novato: único por `promotionId`.
  Reinício ou evento repetido não duplica personagem.
- Eventos são gravados no PostgreSQL na mesma transação da mudança de estado e publicados depois do commit.
- Fill: único por `(broker, fillId)`.

## 7. Segurança local (revisão do Cyber)

Servidor escuta só em `127.0.0.1`. Valida o header `Host` (contra DNS rebinding) e **rejeita no servidor**
`Origin` não permitido em escritas e no WebSocket, não apenas via cabeçalhos CORS (padrão
`http://localhost:5173`).
Texto de notícias, mensagens e notas é **não confiável**: renderizar como texto/Markdown sem HTML cru.
`url` só `http`/`https`. `noteRef` não pode sair de `vault/`.
