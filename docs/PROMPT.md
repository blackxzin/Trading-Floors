Você é o engenheiro responsável por implementar o Trading Floors, um projeto open source que combina um escritório 3D navegável com uma simulação de trading multiagente.

Implemente o projeto no workspace. Se já existir código, inspecione a estrutura e preserve o trabalho existente. Quero código executável, testes e documentação de instalação. Trabalhe em entregas incrementais, valide cada etapa e siga para a próxima. Quando uma integração externa depender de credenciais ou de software ausente, mantenha o modo local funcionando e descreva exatamente o que ainda precisa ser testado.

## Produto

Quero entrar em um escritório 3D de quatro andares e acompanhar traders de IA com personagens próprios. Eles trabalham em PCs, conversam, pesquisam, veem notícias na TV, descansam no sofá, colocam hipóteses nos murais e sobem de andar conforme o desempenho. Quero poder clicar no PC de um agente e entender desde a ideia inicial até o resultado da operação.

O backend é a fonte de verdade. O escritório reage a eventos do sistema: início de teste, ordem proposta, ordem rejeitada, execução, revisão, notícia recebida, conversa, promoção e chegada de novato. A animação de um agente sentado no sofá pode representar uma ação social. Uma pausa operacional é um estado explícito que bloqueia novas ordens daquele agente.

## Stack e estrutura

- `backend/`: Java 21, Spring Boot, REST, WebSocket e PostgreSQL para sessões, agentes, estratégias, eventos, carteiras e ordens.
- `frontend/`: React, TypeScript e Three.js com React Three Fiber. Use componentes HTML acessíveis para os painéis abertos ao clicar em objetos 3D.
- `integrations/mt5-bridge/`: ponte local para o MetaTrader 5. Valide os requisitos da integração oficial no sistema em que o terminal vai rodar e documente o cenário para quem desenvolve em Arch Linux.
- `vault/`: notas Markdown compatíveis com Obsidian. A base de conhecimento precisa funcionar mesmo com o aplicativo Obsidian fechado.
- `fixtures/`: dados versionados de preços, calendário, manchetes e sessões para replay reproduzível.
- `README.md`: comandos para subir o projeto, rodar a demo, abrir o vault e configurar a Exness Demo.
- `docker-compose.yml`: ambiente local para os serviços que puderem rodar em contêiner. A ponte MT5 pode rodar separadamente no host que tem o terminal.

## Os quatro andares

1. **Laboratório.** Começa com quatro agentes e quatro vagas de treinamento. Faça os primeiros perfis em cripto, ouro, forex e índice. Usam pesquisa, hipóteses registradas e backtests com separação entre dados de desenvolvimento e avaliação.
2. **Mesa simulada.** Trabalha com cotações atuais, quando disponíveis, e executa ordens num simulador interno que considera custos e condições de execução configurados.
3. **Mesa Exness Demo.** Agentes aprovados operam na mesma conta MT5 demo, com saldo inicial configurado para US$ 1.800 virtuais.
4. **Mesa sênior.** Agentes consistentes continuam em demo, podem receber limites maiores e comentam propostas dos demais. Podem ser rebaixados após revisão ou violação de risco.

Promova agentes com base em critérios configuráveis: resultado líquido, drawdown, amostra mínima, consistência entre sessões, desempenho fora da amostra e respeito às regras. Mostre no PC os critérios cumpridos e pendentes. Uma vitória isolada ou uma operação lucrativa que violou as regras não deve gerar promoção.

Cada promoção que tira um agente do Laboratório abre exatamente uma vaga. Crie um novato com outra especialidade, escolhida entre as áreas e estratégias com menos cobertura. Preserve o ID, histórico, diário e estratégias do agente promovido. No 3D, mostre a mudança de mesa pelo elevador e a chegada do novato. Modele promoções e admissões de modo que reiniciar o sistema ou receber um evento repetido não duplique personagens. Se um agente voltar ao Laboratório lotado, mantenha-o em revisão até haver vaga.

## Orçamento e comportamento dos agentes

Exiba separadamente o patrimônio da conta demo, o resultado de cada agente, o limite aprovado para a rodada, a margem usada e a perda máxima permitida. A conta tem US$ 1.800 no total. Os orçamentos individuais são limites internos controlados pelo backend.

Inclua uma sessão de exemplo em que um agente começa com US$ 50 de limite, termina a sessão com US$ 35 no saldo virtual atribuído e tem o teto seguinte reduzido para US$ 25. Mostre a recuperação gradual para US$ 35 e US$ 50 após várias sessões aprovadas. Use valores configuráveis e explique na interface o evento que causou cada mudança. Registre o limite global, a exposição agregada e as alocações por agente. Valide volume mínimo, passo de volume e margem antes de enviar ordens à ponte.

Dê aos personagens personalidade e estados como normal, cauteloso, em revisão, em pausa e confiante. Vincule cada estado a comportamentos explícitos. Um cauteloso usa limites menores. Um agente em revisão pode analisar operações e conversar sem abrir posição. Um confiante continua sujeito ao teto vigente. Aplique mudanças de estado por regras rastreáveis e guarde o histórico.

Permita que os agentes conversem sobre eventos do mercado e sobre o trabalho uns dos outros. Uma mensagem pode referenciar notícia, gráfico, ordem, hipótese ou backtest. Use um adaptador de LLM opcional para resumos, diálogos, pesquisa e propostas de estratégia. Forneça um modo local determinístico, sem chave de API. Trate notícias e conteúdo recuperado como dados externos. O LLM não recebe credenciais, acesso direto à corretora ou permissão para alterar regras de risco. Qualquer estratégia revisada recebe uma versão nova e volta ao fluxo de testes antes de operar em demo.

## Escritório 3D

- Construa quatro andares navegáveis com mesas, PCs, elevador, sofá, TV e murais. Use modelos originais ou assets com licença compatível e registre a atribuição.
- Implemente câmera orbital, primeira pessoa com teclado e mouse, seleção direta de andar e opção de acompanhar um agente.
- Mostre os personagens andando, sentando, trabalhando, conversando e trocando de andar. Use animações que funcionem com modelos simples na primeira entrega.
- Nos monitores, mostre ativo, lucro ou prejuízo da sessão e estado do agente. Ao clicar, abra gráfico, operações, custo de execução, orçamento, metas e o motivo da última decisão.
- Coloque a TV no lounge, perto do sofá. Ao clicar, abra as fontes, horários e o histórico das manchetes. Se um agente comentar uma notícia, permita abrir o comentário, a hipótese e o teste associados.
- Crie murais por área: cripto, ouro, prata, forex, ações e índices. Cada cartão mostra autor, hipótese, status, evidências e links para a nota do vault e para o teste. Use os estados proposta, em teste, validada no teste e descartada.
- Dê controles para pausar, avançar e acelerar o replay. Mantenha botões e painéis utilizáveis enquanto a cena 3D estiver carregando.

## Notícias e conhecimento

Crie adaptadores independentes para eventos macroeconômicos e manchetes. Use fontes e feeds permitidos, com atribuição, link e horário. Mostre horário da publicação, última atualização e se o conteúdo é ao vivo, atrasado ou parte de um replay. Garanta deduplicação e exiba o último conteúdo disponível quando uma fonte falhar.

No vault, mantenha diários por agente e pastas para pesquisas, estratégias, resultados e revisões por mercado. Registre fonte original, autor, data, mercado, versão da estratégia e IDs das evidências. Uma hipótese no mural deve apontar para a mesma nota que o usuário consegue abrir no Obsidian. Permita que um novato consulte o histórico da área antes de criar um teste. Em replay e treinamento, disponibilize somente notícias e notas conhecidas até o horário simulado. No teste, uma notícia futura precisa ficar invisível antes da publicação.

## Execução simulada e integração MT5

Implemente primeiro um contrato de corretora e um adaptador de simulação. Depois adicione a ponte MT5 demo. Verifique o modo da conta antes de aceitar ordens e encerre a conexão de execução se for uma conta real. Use IDs de ordem persistentes, reconcilie com o terminal após reconexão e evite novas ordens quando o estado da conta estiver incerto. Nunca faça retry de uma ordem sem conferir se a anterior já foi recebida.

Confira como atribuir ordens e execuções aos agentes com a conta compartilhada. Teste o caso de dois agentes no mesmo símbolo e documente como a implementação lida com contas hedging e netting. Se a atribuição não for confiável em netting, impeça posições de agentes diferentes no mesmo símbolo nesse modo. Registre P&L realizado e não realizado, taxas e ajustes previstos na fonte. Use configuração local e variáveis de ambiente para segredos. Disponibilize pausa por agente e pausa global de novas ordens.

## Sequência de implementação

1. Entregue o fluxo local completo com quatro andares visíveis, quatro agentes ativos no Laboratório, preços e notícias de replay, monitores clicáveis, TV, mural e uma promoção com entrada de um novato.
2. Adicione carteiras individuais, metas, rebaixamento, orçamento por rodada, conversas com evidências e leitura e escrita no vault.
3. Adicione feeds ao vivo, execução simulada com cotações atuais e a ponte Exness Demo. Valide a ponte com testes de contrato quando não houver terminal ou credenciais. Identifique a validação ao vivo como pendente até fazer uma conexão demo real.
4. Teste o fluxo pela interface, revise a acessibilidade dos painéis e documente os comandos e modos de execução.

## Critérios de aceite

Com uma inicialização local documentada e sem credenciais externas, eu consigo abrir o escritório, entrar em qualquer andar, ver os quatro personagens iniciais, clicar em um monitor e acompanhar o replay. Consigo assistir a uma manchete chegar na TV, ver uma conversa gerar uma hipótese no mural, abrir a nota correspondente no Obsidian e ver o resultado virar parte do histórico. No mesmo replay, um agente perde orçamento, passa por revisão, recupera parte do limite e, quando cumpre os critérios, sobe de andar pelo elevador. Um único novato ocupa a vaga dele.

Teste pelo menos: antecipação indevida de dados em replay, promoção duplicada, persistência após reinício, cálculo de P&L, limites individuais e globais, tentativa de conexão com conta real e reconciliação após falha de rede. No fim, informe o que foi executado, os resultados dos testes e o que ainda depende de integração externa.