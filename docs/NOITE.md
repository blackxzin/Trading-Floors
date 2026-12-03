# Noite na conta demo — comandos

Rodar tudo a partir da raiz do repositório. Nada aqui é feito sem o GO do Boss.

## 0. Antes do GO (todas as condições)

- [ ] Qa: M301–M315 na ponte falsa e M316 (só leitura no `state.json` real) aprovados.
- [ ] Cyber: APPROVED para backend, ponte, adaptador e EA, com os hashes.
- [ ] Ponte, adaptador e EA em commit (`git status --short` sem `integrations/`).
- [ ] `.env` da raiz tem `BRIDGE_TOKEN` igual ao da ponte. Só o Boss mexe em credenciais.
- [ ] EA compilado desta revisão está anexado; uma instância é writer; `ExpectedLogin` e `ExpectedServer` conferidos.
- [ ] Trading continua desativado até Qa passar M301–M316, Cyber aprovar, e Boss der GO explícito.
- [ ] Portas livres: `ss -ltnp | grep -E ':(8791|8792|5173) '` não mostra nada (pare o backend e o front de
      desenvolvimento antes).

## 1. Uma ordem real de teste (lote mínimo, abre e fecha)

Responsável: Boss, só depois de todos os gates acima. Antes, conferir no MT5 que EA usa `TradingEnabled=true`,
`ExpectedLogin`/`ExpectedServer` corretos, terminal em DEMO e negociação automática habilitada. EA e ponte recusam
conta diferente; default EA segue `TradingEnabled=false`. Comando abaixo abre **uma** compra no lote mínimo do símbolo,
com stop loss da corretora, e fecha pelo ticket retornado. Não repetir se resultado for `UNKNOWN`: reconciliar pelo
`clientOrderId` primeiro.

```bash
TF_GO=yes python3 scripts/demo-min-lot-order.py --symbol EURUSDm --confirm-demo-order
```

Esperado: `DEMO smoke complete; min volume; open and ticket-bound close confirmed`. Em `OPEN UNKNOWN` ou `CLOSE UNKNOWN`,
parar; não rodar teste de novo até revisar `/orders/<clientOrderId>`, estado/ledger EA e posições no MT5.

## 2. Início da noite (ao vivo)

```bash
mkdir -p logs
TF_GO=yes TF_MODE=live setsid nohup scripts/run-overnight.sh >logs/run.log 2>&1 &
```

Com `TF_GO=yes`, script sobe ponte **Python Linux nativa**, no diretório `integrations/mt5-bridge`, porta `8792`, lendo
`MT5_FILES_DIR` (default: `~/.wine-tf/drive_c/Program Files/MetaTrader 5 EXNESS/MQL5/Files`). `BRIDGE_TOKEN`, login,
servidor e lista de símbolos vêm do allowlist em `integrations/mt5-bridge/.env`; senha MT5 não entra no processo Python.
Com `TF_GO=yes` o backend **recusa** ponte falsa (`TRADING_BRIDGE_ALLOW_FAKE=false`, mesmo que o ambiente diga outra
coisa). Ensaio com a ponte falsa: `scripts/run-overnight.sh` (sem `TF_GO`); só nesse caminho o backend aceita a ponte
falsa, e sem `BRIDGE_TOKEN` o script gera um token descartável. `TF_GO` com outro valor não sobe nada. Teste dos
caminhos (não sobe nada): `scripts/test-run-overnight.sh`.

Conferir depois de 1 a 2 minutos:

```bash
tail -n 20 logs/supervisor.log
curl -sf http://127.0.0.1:8791/api/v1/health; echo
curl -sf http://127.0.0.1:8791/api/v1/snapshot | python3 -c 'import json,sys; d=json.load(sys.stdin); b=d["brokers"][0]; print("mode", d["mode"], "| pause", d["globalPause"], d["haltReason"], "| demo", b["accountMode"], "| aceita ordens", b["acceptingOrders"], b["message"], "| equity", d["account"]["equity"], "| posições", sum(len(p["positions"]) for p in d["portfolios"]))'
```

Esperado: `mode LIVE`, `pause False None`, `demo DEMO`, estado reconciliado e patrimônio igual ao do terminal. Se EA
mantiver `TradingEnabled=false`, ponte fica sem ordens; só Boss pode habilitar após gate e GO.
A primeira ordem só pode sair depois de 4 barras de 5 minutos (cerca de 20–25 min) e só se a regra de momentum der
sinal; ficar sem ordens não é, por si, uma falha.

Tela: <http://127.0.0.1:5173>. Logs: `logs/{supervisor,backend,bridge,front,postgres,build}.log`.

## 3. Parada de emergência

Pausa global (nenhuma ordem nova; não fecha posições):

```bash
scripts/kill-switch.sh pause "motivo"
```

Desfazer: `scripts/kill-switch.sh resume`. Se a causa for do backend (conta real, posição desconhecida, perda do dia),
a pausa volta sozinha.

Parar tudo:

```bash
kill -TERM "$(cat logs/supervisor.pid)"
```

**Posições abertas continuam abertas** depois da pausa ou da parada. Com o backend no ar elas ainda fecham no fim da
barra ou da rodada; com tudo parado, só o stop loss da corretora protege. Para zerar na hora, feche-as no próprio
terminal MetaTrader 5.

## Limites da noite

Lote mínimo; uma posição por símbolo; símbolos `BTCUSDm`, `XAUUSDm`, `EURUSDm`, `US500m`; spread até 5 bps; margem
agregada até US$ 300; perda do dia de US$ 60 pausa e fecha tudo. Valores em `backend/src/main/resources/application.properties`.
