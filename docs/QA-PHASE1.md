# QA — Fase 1 local

Base verificada: `4733fc5` (interface/arte), `ff717ae` (regressão L07), `25c4a87` (concorrência S04), `8a43bac`/`520337f` (interação 3D), `e58c379`/`d30eeab` (resposta da API e timeout da UI). Modo local, sem credenciais ou conexão externa. O Boss e o Deve front end 2 testaram a interação 3D com WebGL2; o navegador privado do QA não oferece WebGL2, então o QA conferiu as capturas e repetiu o fluxo dos painéis HTML nele.

| Caso | Resultado | Evidência / limite |
| --- | --- | --- |
| L01 | Passou | README sobe API, PostgreSQL e Vite; quatro agentes Lab e quatro andares no snapshot e nas capturas; painéis HTML funcionam sem WebGL. |
| L02 | Passou por evidência compartilhada | Boss e Deve front end 2 verificaram primeira pessoa, WASD, Escape, seguir agente e cliques 3D em monitor, TV, mural, sofá e elevador com WebGL2; capturas em `trading-floors-shots/v6/l02-*.png`. QA repetiu foco/Escape e PC na interface HTML; sem WebGL2 próprio para repetir os cliques 3D. |
| L03 | Passou | Pausar, avançar, velocidade e reinício conferidos no REST e na UI; 97 snapshots do replay seguiram o relógio e a ordem. |
| L04 | Passou no modo local | Preços, notícias, atualizações e notas futuras não apareceram antes do horário; nota sem `conhecido_em` ficou oculta. Não há prompt de LLM na fase 1. |
| L05 | Passou | Manchete, conversa, hipótese e nota do vault conferidas na API/TV/mural; PC mostra P&L, fills e taxas. A nota abre em Markdown no painel; abertura nativa do `obsidian://` não foi confirmada no navegador privado. |
| L06 | Passou | Um `AGENT_PROMOTED`, um `ROOKIE_JOINED`, cinco agentes após passo 52; duplicata/reinício não criam outro novato. `promotion-elevator.png` e `promotion-step-52.png` mostram a rota e o estado final; movimento foi observado pelo Deve front end 2. |
| L07 | Passou com simulação | Teste injeta falha no listener após commit e confirma evento, promoção, novato e sequência após recriar Engine; teste de WebSocket confirma reenvio por `seq`. Não foi usado kill real no intervalo commit/publicação. |
| L08 | Passou | TV e mural exibiram estados vazios antes dos eventos e atualizaram depois. Falha de feed externo pertence à fase 3. |
| S01 | Passou | Testes e chamadas REST recusam Origin/Host inválidos, corpo/comando inválido e WS de origem estranha. |
| S02 | Não aplicável ainda | Fase 1 não recebe credenciais; teste canário deve rodar quando existir conexão de corretora. |
| S03 | Parcial | Teste unitário recusa `REAL` no risco/simulador. MT5/Binance reais e troca de conta pertencem à integração futura. |
| S04 | Passou no processo local | Testes com 8 ordens concorrentes de um agente e 4 agentes por 5 rodadas preservam os tetos individual e global; promoção idempotente testada. Não cobre múltiplas instâncias do backend. |
| S05 | Parcial | Markdown/HTML externo sanitizado em teste. Feed XML externo e LLM não existem no fluxo local da fase 1. |
| S06 | Passou | Testes de travessia, caminho absoluto, symlink e nota ativa; API não lê fora do vault. |
| S07 | Passou no modo local | Testes e 97 snapshots não expõem dados futuros em REST/WS/vault/UI; prompt de LLM não existe na fase 1. |

Verificação final: backend `./gradlew test --offline --rerun-tasks` (21/21), frontend `npm test` (48/48), `npm run build` (passou). Um JAR recompilado enquanto o servidor antigo o executava fez a API aceitar conexão e não responder; `backend/run-local.sh` agora executa uma cópia privada. QA confirmou `/api/v1/snapshot` e `/api/v1/agents/agt_crypto/chart` com HTTP 200 em menos de 0,01 s e PC com gráfico, três fills e taxas totais 0,03. O cliente agora encerra requests após 8 s e oferece retry. O teste de SceneErrorBoundary imprime `no WebGL2` esperado no stderr e termina verde. O build avisa bundle acima de 500 KB; FPS não foi medido. O banco isolado `tradingfloors_qa` e `/tmp/tf-qa-vault` foram criados pelo QA e permanecem para retestes; os serviços de teste do QA foram parados.
