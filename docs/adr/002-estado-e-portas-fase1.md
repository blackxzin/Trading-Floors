# ADR 002 — Persistência e portas na fase 1

Status: proposta (Dev beck end; Deve beck end2 revisa quando voltar)

## Decisão
- O estado da sessão é um documento JSON em `tf_session`, gravado na mesma transação dos eventos (`tf_event`).
  Unicidade de promoção, novato, ordem e fill em tabelas próprias.
- API em `127.0.0.1:8791` e Postgres em `127.0.0.1:5442` (8080, 5432, 5433 e 8787 já estão ocupadas na máquina).
- Replay roteirizado por `fixtures/v1/script.json` (modo local determinístico, sem LLM).

## Consequências
- Tabelas normalizadas de agentes, estratégias, carteiras e ordens ficam para a fase 2.
- O simulador guarda fills só em memória. Antes de uma corretora externa, o envio precisa de duas transações
  (gravar o ID, depois enviar) e reconciliação.
