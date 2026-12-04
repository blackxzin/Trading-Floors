# Trading Floors — plano da equipe (Boss)

Especificação completa: [PROMPT.md](PROMPT.md). Fluxo: [FLUXOGRAMA.md](FLUXOGRAMA.md).
Projeto próprio do Lucas (GitHub `blackxzin`). Não tem relação com `open-source/`.

## Quem faz o quê

| Área | Dono | Dupla / revisão |
|------|------|-----------------|
| `backend/` (Java 21, Spring Boot, REST, WebSocket, PostgreSQL): agentes, andares, promoção, orçamento, risco, replay, eventos | Dev beck end | Deve beck end2 |
| `integrations/` (contrato de corretora, simulador, ponte MT5 Exness Demo, Binance Testnet), `fixtures/` | Deve beck end2 | Dev beck end |
| `frontend/` (React, TS, Three.js/R3F): escritório 3D, câmeras, animações | Deve Front end | Deve front end 2 |
| Painéis HTML acessíveis (PC, TV, mural, orçamento), controles de replay | Deve front end 2 | Deve Front end |
| `vault/` (cérebro dos agentes): escrita/leitura pelo backend, modelos de nota | Dev beck end | Boss revisa a estrutura |
| Plano de testes, testes de aceite, e2e | Qa | — |
| Segredos, guarda de conta real, isolamento do LLM, credenciais de corretora | Cyber | — |

As duplas questionam as decisões uma da outra. Decisões que afetam mais de uma área viram ADR em `docs/adr/` e nota em `vault/Equipe/`.

## Fases (cada uma termina com QA + Cyber antes da próxima)

0. **Contrato** — Dev beck end escreve `docs/CONTRATO-EVENTOS.md` (eventos WebSocket e REST: teste iniciado, ordem proposta/rejeitada/executada, revisão, notícia, conversa, promoção, novato, mudança de estado/orçamento). Deve Front end aprova. Ninguém codifica integração antes disso.
1. **Fluxo local completo** — 4 andares visíveis, 8 mesas no Laboratório com o roster seguro de replay (12 traders + 20 suporte; suporte sem orçamento/ordem), replay de preços e notícias pelas fixtures, monitores clicáveis, TV, mural, 1 promoção com 1 novato pelo elevador.
2. **Carteiras e cérebro** — orçamento por rodada (exemplo 50 → 35 → teto 25 → 35 → 50), metas, rebaixamento, estados (normal, cauteloso, em revisão, em pausa, confiante), conversas com evidência, leitura e escrita no vault.
3. **Ao vivo e corretoras** — obrigatório antes de qualquer corretora: fechamento forçado quando o agente entra em revisão (não só no fim da rodada); feeds ao vivo, simulador com cotação atual, ponte Exness Demo (MT5) e Binance Testnet. Sem terminal/credenciais: testes de contrato e "validação ao vivo pendente".
4. **Acabamento** — teste pela interface, acessibilidade dos painéis, README com todos os comandos.

## Conexão com corretoras (Exness e Binance)

Ver [ADR 001](adr/001-conexao-corretoras.md). Resumo: o app tem a tela **"Conectar corretora"** com Exness (conta MT5 Demo) e Binance (Spot Testnet por chave de API). Não existe "entrar com Exness" público; o "entrar com Binance" (OAuth) só sai para parceiros aprovados pela Binance, então fica como adaptador futuro.

## Decisões do Lucas

- Senha MT5 só no `.env` da ponte (ADR 001).
- Rebaixado tem prioridade na próxima vaga do Laboratório: quando uma promoção abre vaga e há rebaixado esperando, ele ocupa a mesa e não entra novato (ordem de chegada se houver vários).

## Regras para todos

- Commits não levam coautores automáticos nem rodapé de geração. Autor: blackxzin.
- Nada vai para o GitHub (repo, push) sem aprovação do Lucas, pelo Boss.
- Segredos só em `.env` local (no `.gitignore`) ou variável de ambiente. O LLM nunca vê credenciais nem fala com a corretora.
- Só conta **demo/testnet**. Conta real detectada = desconecta e recusa ordens.
- Modo local sem chave de API sempre funcionando (LLM determinístico, replay das fixtures).
- Testes obrigatórios (lista no fim do PROMPT.md): antecipação de dados no replay, promoção duplicada, persistência após reinício, P&L, limites individuais e globais, conta real, reconciliação após falha de rede.
- Cada entrega relata: o que rodou, resultado dos testes e o que depende de integração externa.
