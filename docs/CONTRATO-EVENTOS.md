# Contrato de eventos e REST (v1.2.1)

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
- Promoção: única por `(agentId, fromFloor, evaluationId)`. Cada promoção preenche a vaga uma vez: novato ou rebaixado em espera, único por `promotionId`.
  Reinício ou evento repetido não duplica personagem.
- Eventos são gravados no PostgreSQL na mesma transação da mudança de estado e publicados depois do commit.
- Fill: único por `(broker, fillId)`.
- v1.2, por sessão: fechamento de rodada `(roundId)`; mudança de teto `(agentId, roundId, reasonCode)`; mudança de
  estado por regra `(agentId, causeEventId, to)`; avaliação de promoção e rebaixamento `(agentId, floor, roundId)`.

## 8. Fase 2 — carteiras, rodadas, estados e promoção (v1.2, aprovado pelo Deve Front end; ajustes do Cyber aplicados; implementado)

Só acrescenta campos e eventos. Valores abaixo são o padrão, configuráveis no backend (`Model.Rules`, gravadas com a
sessão). Demo: 96 passos = 4 rodadas de 24; o novo teto vale quando a rodada seguinte abre; promoção no passo 72.

### Rodada
O replay é dividido em rodadas. `Round {roundId, index, startTime, endTime, status: "OPEN"|"CLOSED"}`.
| Evento | data |
|---|---|
| `ROUND_STARTED` | `{round}` |
| `ROUND_FINISHED` | `{round, results: [{agentId, startBalance, endBalance, netPnl, fees, violations, approved, previousLimit, nextLimit}]}` |

Rodada **aprovada**: o agente teve na rodada uma operação encerrada ou um teste executado pelo backend (conversa ou
texto de LLM não contam), nenhuma violação e perda abaixo de 20% do limite.
Posições abertas são encerradas no fim da rodada. Esse fechamento forçado só reduz posição e vale mesmo em
`PAUSED`, `REVIEW`, `MAX_LOSS` ou pausa global; com conta real ou estado incerto nada é enviado.

**Violação**: `VOLUME_MIN`, `VOLUME_STEP`, ou `AGENT_LIMIT` por margem acima do teto. `GLOBAL_*`, `MARGIN`, pausas e
"já há posição aberta" não são violação. O critério `RULES` conta todas as violações da sessão.

### Orçamento (por agente, dentro da conta demo única de US$ 1.800)
`Budget {agentId, roundId, limit, effectiveLimit, balance, nextLimit?, maxLoss, lossUsed, marginUsed, approvedStreak}`
- `balance` começa a rodada igual a `limit`; `effectiveLimit` = `limit` (metade se `CAUTIOUS`, 0 se `REVIEW`/`PAUSED`).
- `balance` = `limit` + P&L realizado + não realizado − taxas da rodada; `lossUsed` = máx(0, `limit` − `balance`),
  reavaliado a cada passo.
- Dois tetos diferentes: o **teto de alocação** é o orçamento de cada agente (a soma possível, 16 mesas no maior
  degrau, cabe na conta de US$ 1.800); o **limite global** (`globalLimit`) é o teto de **margem aberta somada**,
  conferido em cada ordem. A soma dos orçamentos pode passar do `globalLimit`; a margem aberta não. Nenhum teto
  individual pode ser maior que o `globalLimit`. O servidor recusa iniciar se a configuração violar isso.
- `maxLoss` = 30% do `limit`. Atingida: novas ordens recusadas com `MAX_LOSS`.
- Escada de teto `[25, 35, 50]`. Demo: limite 50, termina com 35 → próximo teto **25**; cada sequência de
  rodadas aprovadas sobe um degrau (25 → 35 → 50).
- `BUDGET_CHANGED {budget, previousLimit, reasonCode, reason, causeEventId}`; `causeEventId` = evento que causou
  (ordem executada ou `ROUND_FINISHED`). `reasonCode`: `ROUND_LOSS`, `ROUND_APPROVED`, `RULE_VIOLATION`, `DEMOTION`, `PROMOTION_BONUS`.

**Bônus de promoção:** cada promoção soma `rules.promotionBonus` (padrão `100.00`) ao teto do agente, a partir da
rodada seguinte (`BUDGET_CHANGED` com `reasonCode: "PROMOTION_BONUS"`, também em `budgetHistory`; `reason` cita a
promoção). O valor é cortado para caber no `globalLimit` e na conta de US$ 1.800 (reservando o teto inicial das mesas
vazias); sem folga, não há mudança. `Budget` ganha `bonus` (parte do `limit` vinda de promoções): a escada
25/35/50 vale para `limit - bonus`. O rebaixamento zera o bônus. Uma vez por `promotionId`.
- `Account` ganha `allocations: [{agentId, limit, marginUsed, exposure}]`.
- Novo código de rejeição: `MAX_LOSS`.

### Estados (regra em `reasonCode`, histórico em `stateHistory`)
Precedência: `PAUSED` > `REVIEW` > `CAUTIOUS` > `NORMAL` > `CONFIDENT`. Regras só endurecem, exceto as recuperações
da tabela. Nenhuma regra tira uma pausa manual: em `PAUSED` ela muda o estado "por baixo", que `resume` restaura.
Aguardando mesa (`awaitingLabSeat`) permanece em `REVIEW`.
`AGENT_STATE_CHANGED {from, to, reasonCode, reason, causeEventId}`
| De → para | `reasonCode` | Quando |
|---|---|---|
| `NORMAL`/`CONFIDENT` → `CAUTIOUS` | `ROUND_LOSS` | rodada terminou com perda ≥ 20% do limite |
| qualquer → `REVIEW` | `MAX_LOSS`, `RULE_VIOLATION` | perda máxima atingida, ou ordem acima do teto/volume proibido |
| `REVIEW` → `CAUTIOUS` | `REVIEW_DONE` | 1 rodada em revisão sem violação |
| `CAUTIOUS` → `NORMAL` | `ROUND_APPROVED` | 1 rodada aprovada |
| `NORMAL` → `CONFIDENT` | `STREAK` | 3 rodadas aprovadas seguidas com lucro (teto continua valendo) |
| qualquer ↔ `PAUSED` | `MANUAL_PAUSE`, `MANUAL_RESUME` | comando do usuário |

`REVIEW`: conversa e analisa, não abre posição (fechar é permitido). `PAUSED`: nenhuma ordem nova.
`REVIEW_STARTED` / `REVIEW_FINISHED {reviewId, reason, outcome?, noteRef}`.

### Promoção e rebaixamento
Avaliada **só no fim da rodada** (uma vitória isolada não promove). Critérios (`Criterion.code`): `MIN_TRADES` (3),
`NET_PNL` (> 0), `MAX_DRAWDOWN` (≤ 10), `CONSISTENCY` (2 rodadas aprovadas seguidas), `OUT_OF_SAMPLE` (teste
aprovado), `RULES` (0 violações). `PROMOTION_EVALUATED` e `criteria` em `GET /agents/{id}` como hoje.
Rebaixamento (acima do Lab): violação ou 2 rodadas reprovadas seguidas → `AGENT_DEMOTED {demotionId, fromFloor,
toFloor, toDeskId?, reason}`. Lab sem mesa: `toFloor` = `fromFloor`, estado `REVIEW` e `Agent.awaitingLabSeat=true`.
`Agent` ganha `awaitingLabSeat`.

**v1.2.1 — prioridade na vaga:** a vaga aberta por uma promoção vai para o rebaixado que espera há mais tempo (FIFO);
novato (`ROOKIE_JOINED`) só se ninguém espera. Quando ele desce, há um **segundo** `AGENT_DEMOTED` com o mesmo
`demotionId`, `toFloor: "LAB"`, `toDeskId` e `promotionId`. No fim da rodada, rebaixamentos são tratados antes das
promoções.

### Snapshot
Ganha `round: Round` e `rules {globalLimit, ladder, maxLossPct, cautiousFactor, promotion: [Criterion sem current/met]}`.
`budgetHistory`: `{time, roundId, previousLimit, limit, reasonCode, reason, causeEventId}`.
`stateHistory`: `{time, from, to, reasonCode, reason, causeEventId}`.

## 9. Fronteira da camada de LLM (interna, sem rota HTTP)

- O motor monta um **DTO imutável** (record) e só ele chega ao adaptador:
  `LlmContext {sessionId, simTime, agentId, market, task, news: [{newsId, headline, summary?, source}],
  notes: [{noteRef, markdown}]}`. Sem credenciais, ordens, orçamentos, regras, `Engine`, `Risk`, `Store` ou corretora.
- `notes` vem de `VaultService.readArea(market, simTime, sessionId, limit)`: mesmos filtros de `read`, sem notas de
  backtest nem a seção "Resultado" (dados de avaliação).
- A resposta é um tipo fechado (resumo, fala, pesquisa ou proposta de estratégia) e é **não confiável**.
- A chamada acontece **fora do lock do motor e de transação**, com timeout; falha cai no modo local.
- Antes de gravar, o motor revalida: mesma `sessionId`, o agente existe, o `simTime` não recuou e toda referência
  já era conhecida no `simTime` do contexto. Caminho, autor, `conhecido_em`, status e versão são do backend.
- Estado: contrato definido; adaptador e ligação no motor **ainda não implementados**.

## 10. Modo ao vivo (fase 3; testado só com corretora falsa)

- Snapshot ganha `mode: "REPLAY" | "LIVE"` e `haltReason: string | null` (por que o backend travou a pausa global).
  O front deve usar `mode` para o selo (a ponte caída continua sendo LIVE) e esconder os controles de replay:
  `POST /replay/*` responde `400` no modo ao vivo.
- `brokers[0]`: `connected` = ponte no ar; `accountMode`; `stateCertain` = reconciliado; `acceptingOrders`; `message`
  diz o motivo do bloqueio.
- Envio em duas fases: `ORDER_SENT` é a intenção gravada; depois vem `ORDER_EXECUTED`, `ORDER_REJECTED` ou
  `ORDER_STATUS_CHANGED` com `status: "UNKNOWN"`. `Order` ganha `closing`, `stopLoss`, `positionId`.
- Rejeições novas: `ORDER_PENDING`, `SPREAD`, `SYMBOL_BUSY`, `BROKER_REJECTED`, `NOT_EXECUTED`.
- `account` ao vivo vem da corretora: `initialBalance` (primeiro saldo visto pela sessão), `balance` e `equity`
  (zero até a primeira leitura). A conta de US$ 1.800 vale só no replay; margem e bônus usam o patrimônio da
  corretora, e se ele não cobrir os limites configurados entra pausa travada.
- Símbolos: agentes e API usam os nomes canônicos; `trading.mt5.symbol-map` traduz para a Exness
  (`BTCUSDm`, `XAUUSDm`, `EURUSDm`, `US500m`; lote mínimo do `US500m` observado: 0.14).
- `PRICE_BAR` ao vivo usa `feed: "LIVE"`; não há notícias, hipóteses nem testes ao vivo (portanto não há promoção).
- Só agentes dos andares em `trading.live.floors` operam na corretora. Padrão: todos os andares, lote mínimo (decisão
  do Lucas para a primeira noite demo; a especificação restringiria a `EXNESS_DEMO,SENIOR`).
- Pausa global travada pelo backend (conta real, posição desconhecida ou divergente, perda do dia) volta enquanto a
  causa existir, mesmo após `/trading/resume`.

## 7. Segurança local (revisão do Cyber)

Servidor escuta só em `127.0.0.1`. Valida o header `Host` (contra DNS rebinding) e **rejeita no servidor**
`Origin` não permitido em escritas e no WebSocket, não apenas via cabeçalhos CORS (padrão
`http://localhost:5173`).
Texto de notícias, mensagens e notas é **não confiável**: renderizar como texto/Markdown sem HTML cru.
`url` só `http`/`https`. `noteRef` não pode sair de `vault/`.
