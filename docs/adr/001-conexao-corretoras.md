# ADR 001 — Conexão com Exness e Binance

Status: aceito (Boss)

## Contexto
O Lucas quer que o app aceite "login com a Exness ou Binance". Até onde a equipe sabe (a confirmar pela Deve beck end2 na fase 3), a Exness não oferece login OAuth público, e a conta de negociação é acessada pelo terminal MetaTrader 5. A Binance tem "Log in with Binance" (OAuth), mas só para parceiros aprovados. Para chaves de API, existe a Spot Testnet.

## Decisão
- Tela **"Conectar corretora"**, com um adaptador por corretora atrás do mesmo contrato (`BrokerAdapter`):
  - **Exness Demo**: login, senha e servidor da conta MT5 **demo**, guardados só na ponte MT5 local (`integrations/mt5-bridge/`, `.env`). O backend confere se a conta é demo antes de aceitar ordens.
  - **Binance Testnet**: chave e segredo de API da Spot Testnet, guardados criptografados no backend e nunca devolvidos pela API nem enviados ao LLM.
  - **Simulador interno**: padrão, sem credencial.
- A senha MT5 nunca é digitada no app: fica só no `.env` da ponte (decisão do Lucas, recomendação do Cyber). A tela "Conectar corretora" mostra o estado da ponte e a conta demo detectada.
- O OAuth da Binance fica como adaptador futuro, caso o Lucas consiga aprovação como parceiro.
- Conta real (Exness real ou Binance produção) é recusada e a conexão de execução é encerrada.

## Consequências
- O Cyber revisa o armazenamento das credenciais e a guarda de conta real.
- O README explica como criar a conta demo da Exness e as chaves da Binance Testnet.
