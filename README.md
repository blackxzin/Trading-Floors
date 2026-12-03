# Trading Floors

Escritório 3D de quatro andares com traders de IA numa simulação. **Só dados de replay fictícios e simulador interno:
nenhuma chave, conta ou dinheiro real.**

## Subir o modo local

Precisa de Java 21, Docker e Node.

```bash
cp .env.example .env            # preencha POSTGRES_PASSWORD (qualquer senha local)
docker compose up -d --wait     # PostgreSQL em 127.0.0.1:5442
set -a; . ./.env; set +a
./backend/run-local.sh                     # API em http://127.0.0.1:8791 (roda uma cópia do jar)
(cd frontend && cp .env.example .env && npm install && npm run dev)   # outro terminal; http://localhost:5173
```

Portas ocupadas? Use `SERVER_PORT` e `POSTGRES_PORT`.

## Demo

O replay começa pausado. Controle pela interface ou pela API:

```bash
post() { curl -s -XPOST "http://127.0.0.1:8791/api/v1$1" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $(cat /proc/sys/kernel/random/uuid)" -d "$2"; echo; }
post /replay/play '{}'; post /replay/speed '{"speed":5}'
post /replay/step '{"steps":10}'
post /replay/restart '{}'
```

Em 96 passos de 5 minutos (4 rodadas de 24; o ouro perde na 1ª rodada, o teto cai de 50 para 25 e volta a 50): manchetes chegam, agentes conversam, hipóteses viram notas e backtests, o ouro perde e
fica cauteloso, o forex tem ordem rejeitada por limite, o agente de cripto é promovido e entra um novato.

## Vault

Abra `vault/` no Obsidian ("Open folder as vault"). O Obsidian não precisa estar aberto. Cada sessão de replay
grava em subpastas `ses_…` (ignoradas pelo Git), para uma sessão nova não enxergar o "futuro" da anterior.

## Testes

```bash
(cd backend && ./gradlew test)   # usa H2 em memória; não precisa de Docker
(cd frontend && npm run build)  # ainda sem testes automatizados no frontend
```

## Rodar a noite toda (modo ao vivo)

```bash
scripts/run-overnight.sh                  # modo ao vivo contra a ponte FALSA (padrão)
TF_MODE=replay scripts/run-overnight.sh   # replay com o simulador, sem ponte
scripts/kill-switch.sh pause "motivo"     # pausa global de novas ordens (resume desfaz)
```

Sobe postgres, ponte, backend e front, reinicia o que cair ou parar de responder; logs em `logs/`; Ctrl+C encerra.
Unidade systemd opcional em `scripts/systemd/`. A ponte roda em Python Linux e fala com o EA MT5 por arquivos em
`MQL5/Files`. `TF_GO=yes` liga essa ponte real; usar só após gates de Qa, Cyber e GO do Boss. Sem essa variável, ponte
FAKE funciona só para testes. O EA mantém negociação desativada por padrão. Limites ao vivo em `trading.live.*`
(`application.properties`).

## Pendente (fases 2 a 4)

Binance Testnet e confirmação de operação da ponte MT5. Contrato: [docs/CONTRATO-EVENTOS.md](docs/CONTRATO-EVENTOS.md).
